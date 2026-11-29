"use server";

import { createHash, randomBytes } from "node:crypto";
import { and, eq, isNull, ne, sql } from "drizzle-orm";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { z } from "zod";
import { explainChecksWithAi, extractOfferLetterWithAi } from "@/lib/ai/client";
import { offerLetterExtractionSchema, type OfferLetterExtraction } from "@/lib/ai/schemas";
import {
  computeVerificationStatus,
  runSubmissionChecks,
  type OfferCheckItem,
} from "@/lib/checks/run-checks";
import {
  computeOfferFingerprint,
  normalizeName,
  SIGNED_PAYLOAD_VERSION,
  signOfferPayload,
  verifyOfferSignature,
} from "@/lib/crypto/offer-signature";
import { validateUploadedFile } from "@/lib/documents/validate-file";
import { extractRegistrableDomain } from "@/lib/domains/classify-email-domain";
import { getEnv } from "@/lib/env";
import { isSanctionRestrictive } from "@/lib/permissions";
import { appendAuditEntry } from "@/server/audit/append-audit-entry";
import {
  getSessionContext,
  requirePermission,
  type ActionResult,
} from "@/server/auth/guards";
import { getDb } from "@/server/db";
import {
  caseEvidence,
  fraudCase,
  notification,
  offer,
  organization,
  orgDomain,
  sanction,
  submission,
  verificationRequest,
} from "@/server/db/schema";
import { storeEncryptedDocument } from "@/server/documents/store";
import { sendEmail } from "@/server/email/mailer";
import { checkRateLimit } from "@/server/rate-limit";

export interface ExtractedUploadDraft {
  documentId: string;
  fileSha256: string;
  pdfTextLayer: string;
  extraction: OfferLetterExtraction;
  alreadyUploadedSubmissionId?: string;
}

const confirmSubmissionSchema = z
  .object({
    documentId: z.string().uuid(),
    fileSha256: z.string().length(64),
    pdfTextLayer: z.string().max(12000).default(""),
    extractionJson: z.string().max(25000),
    issuerName: z.string().trim().min(1).max(200),
    issuerEmail: z.string().trim().max(254).optional().or(z.literal("")),
    issuerWebsite: z.string().trim().max(200).optional().or(z.literal("")),
    offerCode: z.string().trim().max(40).optional().or(z.literal("")),
    candidateName: z.string().trim().min(1).max(200),
    role: z.string().trim().min(1).max(200),
    location: z.string().trim().max(200).optional().or(z.literal("")),
    annualCtc: z.coerce.number().int().positive().max(1_000_000_000),
    annualFixed: z.coerce.number().int().nonnegative().max(1_000_000_000),
    annualVariable: z.coerce.number().int().nonnegative().max(1_000_000_000).default(0),
    offerDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
    joiningDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional().or(z.literal("")),
    expiryDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional().or(z.literal("")),
  })
  .strict();

/** Uploads an offer letter, checks magic bytes, encrypts it, and runs Gemini extraction. */
export async function uploadAndExtractAction(
  _prev: ActionResult<ExtractedUploadDraft> | null,
  formData: FormData,
): Promise<ActionResult<ExtractedUploadDraft>> {
  const ctx = await getSessionContext();
  if (!ctx || ctx.user.kind !== "candidate") {
    return { ok: false, error: { code: "FORBIDDEN", message: "Candidate login required." } };
  }

  if (ctx.sanctions.some((s) => isSanctionRestrictive(s))) {
    return {
      ok: false,
      error: {
        code: "SANCTIONED",
        message: "Uploading is restricted on your account while a review or sanction is active.",
      },
    };
  }

  const rl = await checkRateLimit("upload", ctx.user.id);
  if (!rl.allowed) {
    return {
      ok: false,
      error: { code: "RATE_LIMITED", message: "Too many uploads. Wait a few minutes." },
    };
  }

  const file = formData.get("letterFile");
  if (!(file instanceof File) || file.size === 0) {
    return {
      ok: false,
      error: { code: "MISSING_FILE", message: "Select a PDF, PNG, JPEG, or WebP file under 2 MB." },
    };
  }

  const buffer = Buffer.from(await file.arrayBuffer());
  const valid = validateUploadedFile(buffer);
  if (!valid.ok) {
    return { ok: false, error: { code: "INVALID_FILE", message: valid.message } };
  }

  const fileSha256 = createHash("sha256").update(buffer).digest("hex");
  const db = getDb();

  // Same-file shortcut on the same candidate account
  const [existing] = await db
    .select({ id: submission.id })
    .from(submission)
    .where(and(eq(submission.uploaderUserId, ctx.user.id), eq(submission.fileSha256, fileSha256)))
    .limit(1);

  if (existing) {
    return {
      ok: true,
      data: {
        documentId: "",
        fileSha256,
        pdfTextLayer: "",
        extraction: {
          issuerName: null,
          issuerEmail: null,
          issuerWebsite: null,
          offerCode: null,
          candidateName: null,
          candidateEmail: null,
          role: null,
          location: null,
          annualCtc: null,
          annualFixed: null,
          annualVariable: null,
          offerDate: null,
          joiningDate: null,
          expiryDate: null,
          signatoryName: null,
          signatoryTitle: null,
          redFlags: [],
          notes: [],
          documentText: "",
        },
        alreadyUploadedSubmissionId: existing.id,
      },
    };
  }

  let pdfTextLayer = "";
  if (valid.mime === "application/pdf") {
    try {
      const { extractText } = await import("unpdf");
      const textRes = await extractText(new Uint8Array(buffer), { mergePages: true });
      pdfTextLayer = (textRes.text ?? "").slice(0, 12000);
    } catch {
      pdfTextLayer = "";
    }
  }

  const aiRes = await extractOfferLetterWithAi({
    fileBytes: buffer,
    mimeType: valid.mime,
    fileSha256,
  });

  if (!aiRes.ok) {
    return {
      ok: false,
      error: { code: aiRes.error.code, message: aiRes.error.message },
    };
  }

  const stored = await storeEncryptedDocument({
    file,
    kind: "offer_letter",
    ownerUserId: ctx.user.id,
    orgId: null,
  });
  if (!stored.ok) {
    return { ok: false, error: { code: "STORE_FAILED", message: stored.message } };
  }

  return {
    ok: true,
    data: {
      documentId: stored.documentId,
      fileSha256,
      pdfTextLayer,
      extraction: aiRes.data,
    },
  };
}

/** Confirms extracted fields, runs deterministic checks, creates submission/request/auto-case, and gets AI explanation. */
export async function confirmSubmissionAction(
  _prev: ActionResult<{ submissionId: string }> | null,
  formData: FormData,
): Promise<ActionResult<{ submissionId: string }>> {
  const ctx = await getSessionContext();
  if (!ctx || ctx.user.kind !== "candidate") {
    return { ok: false, error: { code: "FORBIDDEN", message: "Candidate login required." } };
  }

  const parsed = confirmSubmissionSchema.safeParse({
    documentId: formData.get("documentId"),
    fileSha256: formData.get("fileSha256"),
    pdfTextLayer: formData.get("pdfTextLayer") ?? "",
    extractionJson: formData.get("extractionJson"),
    issuerName: formData.get("issuerName"),
    issuerEmail: formData.get("issuerEmail") ?? "",
    issuerWebsite: formData.get("issuerWebsite") ?? "",
    offerCode: formData.get("offerCode") ?? "",
    candidateName: formData.get("candidateName"),
    role: formData.get("role"),
    location: formData.get("location") ?? "",
    annualCtc: formData.get("annualCtc"),
    annualFixed: formData.get("annualFixed"),
    annualVariable: formData.get("annualVariable") ?? 0,
    offerDate: formData.get("offerDate"),
    joiningDate: formData.get("joiningDate") ?? "",
    expiryDate: formData.get("expiryDate") ?? "",
  });

  if (!parsed.success) {
    return {
      ok: false,
      error: {
        code: "VALIDATION_ERROR",
        message: parsed.error.issues[0]?.message ?? "Check all confirmed offer fields.",
      },
    };
  }

  let extraction: OfferLetterExtraction;
  try {
    extraction = offerLetterExtractionSchema.parse(JSON.parse(parsed.data.extractionJson));
  } catch {
    return { ok: false, error: { code: "INVALID_EXTRACTION", message: "Invalid extraction payload." } };
  }

  const db = getDb();
  const env = getEnv();

  const issuerEmail = parsed.data.issuerEmail?.trim().toLowerCase() || null;
  const issuerWebsite = parsed.data.issuerWebsite?.trim() || null;
  const offerCode = parsed.data.offerCode?.trim().toUpperCase() || null;
  const issuerDomain =
    extractRegistrableDomain(issuerEmail ?? "") ??
    extractRegistrableDomain(issuerWebsite ?? "") ??
    "unknown.invalid";

  // Match issued offer by code (if provided)
  let matchedByCodeOffer = null;
  if (offerCode) {
    const [issuedRow] = await db
      .select()
      .from(offer)
      .where(and(eq(offer.code, offerCode), eq(offer.source, "issued"), isNull(offer.deletedAt)))
      .limit(1);

    if (issuedRow) {
      const sigValid =
        issuedRow.signature && issuedRow.orgId
          ? verifyOfferSignature(
              {
                version: issuedRow.signedPayloadVersion ?? SIGNED_PAYLOAD_VERSION,
                code: issuedRow.code,
                orgId: issuedRow.orgId,
                issuerDomain: issuedRow.issuerDomain,
                candidateName: issuedRow.candidateName ?? "",
                role: issuedRow.role,
                annualCtc: issuedRow.annualCtc,
                annualFixed: issuedRow.annualFixed,
                annualVariable: issuedRow.annualVariable,
                offerDate: issuedRow.offerDate,
                joiningDate: issuedRow.joiningDate,
                expiresOn: issuedRow.expiresOn,
              },
              issuedRow.signature,
              env.OFFERPRINT_SIGNING_PUBLIC_KEY,
            )
          : false;

      matchedByCodeOffer = {
        id: issuedRow.id,
        code: issuedRow.code,
        orgId: issuedRow.orgId,
        issuerDomain: issuedRow.issuerDomain,
        issuerNameAtIssue: issuedRow.issuerNameAtIssue,
        candidateUserId: issuedRow.candidateUserId,
        candidateEmail: issuedRow.candidateEmail,
        candidateName: issuedRow.candidateName,
        role: issuedRow.role,
        annualCtc: issuedRow.annualCtc,
        annualFixed: issuedRow.annualFixed,
        annualVariable: issuedRow.annualVariable,
        offerDate: issuedRow.offerDate,
        joiningDate: issuedRow.joiningDate,
        signatureValid: sigValid,
      };
    }
  }

  // Match issuer org by domain
  let matchedIssuerOrg: {
    id: string;
    displayName: string;
    primaryDomain: string;
    status: string;
  } | null = null;

  const [domainRow] = await db
    .select({ orgId: orgDomain.orgId })
    .from(orgDomain)
    .where(eq(orgDomain.domain, issuerDomain))
    .limit(1);

  if (domainRow) {
    const [orgRow] = await db
      .select()
      .from(organization)
      .where(eq(organization.id, domainRow.orgId))
      .limit(1);
    if (orgRow) {
      matchedIssuerOrg = {
        id: orgRow.id,
        displayName: orgRow.displayName,
        primaryDomain: orgRow.primaryDomain,
        status: orgRow.status,
      };
    }
  } else {
    const [orgByPrimary] = await db
      .select()
      .from(organization)
      .where(eq(organization.primaryDomain, issuerDomain))
      .limit(1);
    if (orgByPrimary) {
      matchedIssuerOrg = {
        id: orgByPrimary.id,
        displayName: orgByPrimary.displayName,
        primaryDomain: orgByPrimary.primaryDomain,
        status: orgByPrimary.status,
      };
    }
  }

  // Check if the letter names a verified org whose domain differs
  const verifiedOrgs = await db
    .select({ displayName: organization.displayName, primaryDomain: organization.primaryDomain })
    .from(organization)
    .where(eq(organization.status, "verified"));

  const normalizedIssuerName = normalizeName(parsed.data.issuerName);
  const nameMatchedOrg = verifiedOrgs.find((o) => {
    const normOrg = normalizeName(o.displayName);
    return (
      normOrg === normalizedIssuerName ||
      normOrg.includes(normalizedIssuerName) ||
      normalizedIssuerName.includes(normOrg)
    );
  });

  // Check domain blocklist
  const [blocklistRow] = await db
    .select({ id: sanction.id })
    .from(sanction)
    .where(
      and(
        eq(sanction.subjectType, "domain"),
        eq(sanction.domain, issuerDomain),
        eq(sanction.level, "blacklist"),
        isNull(sanction.liftedAt),
      ),
    )
    .limit(1);

  // Duplicate file and fingerprint checks on OTHER accounts
  const otherFileSubs = await db
    .select({ offerId: submission.offerId })
    .from(submission)
    .where(
      and(
        eq(submission.fileSha256, parsed.data.fileSha256),
        ne(submission.uploaderUserId, ctx.user.id),
      ),
    );

  const otherFileIssued = await db
    .select({ id: offer.id })
    .from(offer)
    .where(
      and(
        eq(offer.letterSha256, parsed.data.fileSha256),
        ne(offer.candidateUserId, ctx.user.id),
        isNull(offer.deletedAt),
      ),
    );

  const fingerprint = computeOfferFingerprint({
    candidateName: parsed.data.candidateName,
    issuerDomain,
    role: parsed.data.role,
    annualCtc: parsed.data.annualCtc,
    offerDate: parsed.data.offerDate,
  });

  const otherFingerprintOffers = await db
    .select({ id: offer.id })
    .from(offer)
    .where(
      and(
        eq(offer.fingerprint, fingerprint),
        ne(offer.candidateUserId, ctx.user.id),
        isNull(offer.deletedAt),
      ),
    );

  const checkResult = runSubmissionChecks({
    uploaderUserId: ctx.user.id,
    candidateName: parsed.data.candidateName,
    role: parsed.data.role,
    annualCtc: parsed.data.annualCtc,
    annualFixed: parsed.data.annualFixed,
    annualVariable: parsed.data.annualVariable,
    offerDate: parsed.data.offerDate,
    joiningDate: parsed.data.joiningDate || null,
    expiryDate: parsed.data.expiryDate || null,
    offerCode,
    issuerName: parsed.data.issuerName,
    issuerEmail,
    issuerWebsite,
    pdfTextLayer: parsed.data.pdfTextLayer,
    extraction,
    matchedByCodeOffer,
    matchedIssuerOrg,
    domainBlocklisted: Boolean(blocklistRow),
    nameMatchedOrgDomain: nameMatchedOrg?.primaryDomain ?? null,
    fileSeenOnOtherAccountOfferIds: [
      ...otherFileSubs.map((r) => r.offerId),
      ...otherFileIssued.map((r) => r.id),
    ],
    fingerprintSeenOnOtherAccountOfferIds: otherFingerprintOffers.map((r) => r.id),
    issuerRejectedReason: null,
  });

  const explanationRes = await explainChecksWithAi({
    verificationStatus: checkResult.verificationStatus,
    checks: checkResult.checks.map((c) => ({
      code: c.code,
      strength: c.strength,
      passed: c.passed,
      detail: c.detail,
    })),
    fieldResults: checkResult.fieldResults,
  });

  const submissionId = await db.transaction(async (tx) => {
    const seqRes = await tx.execute(sql`SELECT nextval('offer_code_seq')::bigint AS n`);
    const seqNum = Number((seqRes.rows[0] as { n: string | number } | undefined)?.n ?? 1);
    const code = `OP-${new Date().getUTCFullYear()}-${String(seqNum).padStart(6, "0")}`;

    const [createdOffer] = await tx
      .insert(offer)
      .values({
        code,
        verifyToken: randomBytes(16).toString("base64url"),
        source: "uploaded",
        orgId: matchedIssuerOrg?.id ?? null,
        issuerDomain,
        issuerNameAtIssue: parsed.data.issuerName,
        candidateUserId: ctx.user.id,
        candidateEmail: ctx.user.email,
        candidateName: parsed.data.candidateName,
        role: parsed.data.role,
        location: parsed.data.location || null,
        annualCtc: parsed.data.annualCtc,
        annualFixed: parsed.data.annualFixed,
        annualVariable: parsed.data.annualVariable,
        offerDate: parsed.data.offerDate,
        joiningDate: parsed.data.joiningDate || null,
        expiresOn: parsed.data.expiryDate || null,
        offerStatus: "Offered",
        verificationStatus: checkResult.verificationStatus,
        letterDocumentId: parsed.data.documentId,
        letterSha256: parsed.data.fileSha256,
        fingerprint,
      })
      .returning({ id: offer.id });

    const [createdSubmission] = await tx
      .insert(submission)
      .values({
        offerId: createdOffer.id,
        uploaderUserId: ctx.user.id,
        documentId: parsed.data.documentId,
        fileSha256: parsed.data.fileSha256,
        extracted: extraction,
        corrected: {
          issuerName: parsed.data.issuerName,
          issuerEmail,
          issuerWebsite,
          offerCode,
          candidateName: parsed.data.candidateName,
          role: parsed.data.role,
          annualCtc: parsed.data.annualCtc,
          annualFixed: parsed.data.annualFixed,
          annualVariable: parsed.data.annualVariable,
          offerDate: parsed.data.offerDate,
        },
        checks: checkResult.checks,
        fieldResults: checkResult.fieldResults,
        explanation: explanationRes.ok ? explanationRes.data : null,
        matchedOfferId:
          checkResult.verificationStatus === "Verified" && matchedByCodeOffer
            ? matchedByCodeOffer.id
            : null,
      })
      .returning({ id: submission.id });

    if (checkResult.verificationStatus === "Pending Verification") {
      await tx.insert(verificationRequest).values({
        offerId: createdOffer.id,
        submissionId: createdSubmission.id,
        domain: issuerDomain,
        orgId: matchedIssuerOrg?.status === "verified" ? matchedIssuerOrg.id : null,
        status: "open",
      });
    }

    if (checkResult.autoCaseTarget) {
      const [createdCase] = await tx
        .insert(fraudCase)
        .values({
          source: "system",
          reportedByUserId: null,
          targetType: checkResult.autoCaseTarget === "domain" ? "domain" : "candidate",
          targetUserId: checkResult.autoCaseTarget === "uploader" ? ctx.user.id : null,
          targetDomain: checkResult.autoCaseTarget === "domain" ? issuerDomain : null,
          offerId: createdOffer.id,
          description: `Automatic case opened from submission checks (${checkResult.checks
            .filter((c) => !c.passed)
            .map((c) => c.code)
            .join(", ")}).`,
          status: "reported",
        })
        .returning({ id: fraudCase.id });

      for (const chk of checkResult.checks.filter((c) => !c.passed)) {
        await tx.insert(caseEvidence).values({
          caseId: createdCase.id,
          documentId: parsed.data.documentId,
          note: `${chk.code}: ${chk.detail}`,
          strength: chk.strength,
          addedBy: ctx.user.id,
        });
      }
    }

    await tx.insert(notification).values({
      userId: ctx.user.id,
      type: "submission.checked",
      title: `Offer letter checked: ${checkResult.verificationStatus}`,
      body: `${parsed.data.issuerName} — ${parsed.data.role}`,
      href: `/submissions/${createdSubmission.id}`,
    });

    await appendAuditEntry(
      {
        actorUserId: ctx.user.id,
        actorRole: "candidate",
        action: "submission.checked",
        entityType: "submission",
        entityId: createdSubmission.id,
        payload: {
          offerId: createdOffer.id,
          verificationStatus: checkResult.verificationStatus,
        },
      },
      tx,
    );

    return createdSubmission.id;
  });

  redirect(`/submissions/${submissionId}`);
}

/** Retries generating the plain-English AI explanation for a submission. */
export async function retryExplanationAction(formData: FormData): Promise<ActionResult<null>> {
  const ctx = await getSessionContext();
  if (!ctx) {
    return { ok: false, error: { code: "UNAUTHENTICATED", message: "Log in to continue." } };
  }

  const submissionId = String(formData.get("submissionId") ?? "");
  const db = getDb();
  const [sub] = await db
    .select({ sub: submission, off: offer })
    .from(submission)
    .innerJoin(offer, eq(submission.offerId, offer.id))
    .where(and(eq(submission.id, submissionId), eq(submission.uploaderUserId, ctx.user.id)))
    .limit(1);

  if (!sub) {
    return { ok: false, error: { code: "NOT_FOUND", message: "Submission not found." } };
  }

  const checks = (sub.sub.checks as OfferCheckItem[]) ?? [];
  const fieldResults = (sub.sub.fieldResults as Record<string, string>) ?? {};
  const res = await explainChecksWithAi({
    verificationStatus: sub.off.verificationStatus,
    checks: checks.map((c) => ({
      code: c.code,
      strength: c.strength,
      passed: c.passed,
      detail: c.detail,
    })),
    fieldResults,
  });

  if (!res.ok) {
    return { ok: false, error: { code: res.error.code, message: res.error.message } };
  }

  await db
    .update(submission)
    .set({ explanation: res.data })
    .where(eq(submission.id, submissionId));

  revalidatePath(`/submissions/${submissionId}`);
  return { ok: true, data: null };
}

/** Invites an HR contact by email to register on Offerprint and verify a pending submission. */
export async function inviteHrForSubmissionAction(
  _prev: ActionResult<{ message: string }> | null,
  formData: FormData,
): Promise<ActionResult<{ message: string }>> {
  const ctx = await getSessionContext();
  if (!ctx || ctx.user.kind !== "candidate") {
    return { ok: false, error: { code: "FORBIDDEN", message: "Candidate login required." } };
  }

  const submissionId = String(formData.get("submissionId") ?? "");
  const hrEmail = String(formData.get("hrEmail") ?? "").trim().toLowerCase();
  if (!hrEmail.includes("@")) {
    return { ok: false, error: { code: "INVALID_EMAIL", message: "Enter a valid HR email." } };
  }

  const db = getDb();
  const [vr] = await db
    .select()
    .from(verificationRequest)
    .where(eq(verificationRequest.submissionId, submissionId))
    .limit(1);

  if (!vr) {
    return { ok: false, error: { code: "NOT_FOUND", message: "Verification request not found." } };
  }

  await db
    .update(verificationRequest)
    .set({ invitedHrEmail: hrEmail })
    .where(eq(verificationRequest.id, vr.id));

  if (!hrEmail.endsWith(".example")) {
    const env = getEnv();
    await sendEmail({
      to: hrEmail,
      subject: "Verification request on Offerprint",
      text: `A candidate asked to verify an offer letter for ${vr.domain} on Offerprint. Register your company to review it: ${env.APP_URL.replace(/\/$/, "")}/register-company`,
    }).catch(() => undefined);
  }

  revalidatePath(`/submissions/${submissionId}`);
  return { ok: true, data: { message: `Invitation saved for ${hrEmail}.` } };
}

/** Allows an HR member with verify_offers to confirm (adopt & sign) or reject a candidate submission. */
export async function decideVerificationRequestAction(
  formData: FormData,
): Promise<ActionResult<null>> {
  const permRes = await requirePermission("verify_offers");
  if (!permRes.ok) {
    return permRes;
  }
  const ctx = permRes.data;
  const org = ctx.organization;
  const mem = ctx.membership;
  if (!org || !mem) {
    return { ok: false, error: { code: "NO_ORG", message: "No organization." } };
  }

  const requestId = String(formData.get("requestId") ?? "");
  const decision = String(formData.get("decision") ?? "");
  const reason = String(formData.get("reason") ?? "").trim().slice(0, 300);

  if (!requestId || (decision !== "confirmed" && decision !== "rejected")) {
    return { ok: false, error: { code: "VALIDATION_ERROR", message: "Invalid decision." } };
  }
  if (decision === "rejected" && reason.length < 3) {
    return { ok: false, error: { code: "REASON_REQUIRED", message: "Enter a rejection reason." } };
  }

  const db = getDb();
  const [vr] = await db
    .select()
    .from(verificationRequest)
    .where(
      and(
        eq(verificationRequest.id, requestId),
        eq(verificationRequest.orgId, org.id),
        eq(verificationRequest.status, "open"),
      ),
    )
    .limit(1);

  if (!vr) {
    return { ok: false, error: { code: "NOT_FOUND", message: "Open verification request not found." } };
  }

  const [off] = await db.select().from(offer).where(eq(offer.id, vr.offerId)).limit(1);
  const [sub] = await db.select().from(submission).where(eq(submission.id, vr.submissionId)).limit(1);
  if (!off || !sub) {
    return { ok: false, error: { code: "NOT_FOUND", message: "Offer not found." } };
  }

  const env = getEnv();
  const now = new Date();

  await db.transaction(async (tx) => {
    await tx
      .update(verificationRequest)
      .set({
        status: decision,
        decidedBy: mem.id,
        decisionReason: reason || null,
      })
      .where(eq(verificationRequest.id, vr.id));

    if (decision === "confirmed") {
      const signature = signOfferPayload(
        {
          version: SIGNED_PAYLOAD_VERSION,
          code: off.code,
          orgId: org.id,
          issuerDomain: org.primaryDomain,
          candidateName: off.candidateName ?? "",
          role: off.role,
          annualCtc: off.annualCtc,
          annualFixed: off.annualFixed,
          annualVariable: off.annualVariable,
          offerDate: off.offerDate,
          joiningDate: off.joiningDate,
          expiresOn: off.expiresOn,
        },
        env.OFFERPRINT_SIGNING_PRIVATE_KEY,
      );

      await tx
        .update(offer)
        .set({
          orgId: org.id,
          issuerNameAtIssue: org.displayName,
          verificationStatus: "Verified",
          signature,
          signedPayloadVersion: SIGNED_PAYLOAD_VERSION,
          sentAt: now,
        })
        .where(eq(offer.id, off.id));

      await tx
        .update(submission)
        .set({
          fieldResults: {
            issuerName: "verified",
            candidateName: "verified",
            role: "verified",
            annualCtc: "verified",
            annualFixed: "verified",
            annualVariable: "verified",
            offerDate: "verified",
            joiningDate: "verified",
          },
        })
        .where(eq(submission.id, sub.id));
    } else {
      const prevChecks = (sub.checks as OfferCheckItem[]) ?? [];
      const nextChecks: OfferCheckItem[] = [
        ...prevChecks,
        {
          code: "ISSUER_REJECTED",
          strength: "proven",
          passed: false,
          detail: `Rejected by ${org.displayName}: ${reason}`,
          evidenceIds: [vr.id],
        },
      ];
      const nextStatus = computeVerificationStatus({
        offerStatus: off.offerStatus,
        expiryDate: off.expiresOn,
        issuerMatched: false,
        checks: nextChecks,
      });

      await tx
        .update(offer)
        .set({ verificationStatus: nextStatus, statusReason: reason })
        .where(eq(offer.id, off.id));

      await tx
        .update(submission)
        .set({ checks: nextChecks })
        .where(eq(submission.id, sub.id));
    }

    if (off.candidateUserId) {
      await tx.insert(notification).values({
        userId: off.candidateUserId,
        type: `verification.${decision}`,
        title:
          decision === "confirmed"
            ? `${org.displayName} verified your offer letter`
            : `${org.displayName} rejected your verification request`,
        body: decision === "confirmed" ? `${off.role} is now Verified.` : `Reason: ${reason}`,
        href: `/submissions/${sub.id}`,
      });
    }

    await appendAuditEntry(
      {
        actorUserId: ctx.user.id,
        actorRole: mem.role,
        action: `verification_request.${decision}`,
        entityType: "verification_request",
        entityId: vr.id,
        payload: { orgId: org.id, offerId: off.id },
      },
      tx,
    );
  });

  revalidatePath("/hr/queue");
  revalidatePath(`/submissions/${sub.id}`);
  return { ok: true, data: null };
}
