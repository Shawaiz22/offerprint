import "server-only";
import { randomBytes } from "node:crypto";
import type { ExplanationOutput, OfferLetterExtraction } from "@/lib/ai/schemas";
import type { runSubmissionChecks } from "@/lib/checks/run-checks";
import { appendAuditEntry } from "@/server/audit/append-audit-entry";
import { getDb } from "@/server/db";
import {
  caseEvidence,
  fraudCase,
  notification,
  offer,
  submission,
  verificationRequest,
} from "@/server/db/schema";
import { allocateOfferCode } from "@/server/offers/allocate-offer-code";
import type { ConfirmedSubmissionFields } from "@/server/submissions/confirm-schema";
import type { SubmissionLookups } from "@/server/submissions/gather-check-inputs";

type Tx = Parameters<Parameters<ReturnType<typeof getDb>["transaction"]>[0]>[0];
type CheckResult = ReturnType<typeof runSubmissionChecks>;

export interface PersistSubmissionParams {
  uploader: { id: string; email: string };
  confirmed: ConfirmedSubmissionFields;
  extraction: OfferLetterExtraction;
  checkResult: CheckResult;
  explanation: ExplanationOutput | null;
  lookups: SubmissionLookups;
  normalized: {
    issuerDomain: string;
    issuerEmail: string | null;
    issuerWebsite: string | null;
    offerCode: string | null;
    fingerprint: string;
  };
}

async function insertUploadedOffer(tx: Tx, p: PersistSubmissionParams): Promise<string> {
  const { confirmed, normalized, lookups, checkResult } = p;
  const code = await allocateOfferCode(tx);
  const [created] = await tx
    .insert(offer)
    .values({
      code,
      verifyToken: randomBytes(16).toString("base64url"),
      source: "uploaded",
      orgId: lookups.matchedIssuerOrg?.id ?? null,
      issuerDomain: normalized.issuerDomain,
      issuerNameAtIssue: confirmed.issuerName,
      candidateUserId: p.uploader.id,
      candidateEmail: p.uploader.email,
      candidateName: confirmed.candidateName,
      role: confirmed.role,
      location: confirmed.location || null,
      annualCtc: confirmed.annualCtc,
      annualFixed: confirmed.annualFixed,
      annualVariable: confirmed.annualVariable,
      offerDate: confirmed.offerDate,
      joiningDate: confirmed.joiningDate || null,
      expiresOn: confirmed.expiryDate || null,
      offerStatus: "Offered",
      verificationStatus: checkResult.verificationStatus,
      letterDocumentId: confirmed.documentId,
      letterSha256: confirmed.fileSha256,
      fingerprint: normalized.fingerprint,
    })
    .returning({ id: offer.id });
  return created.id;
}

async function insertSubmissionRow(tx: Tx, offerId: string, p: PersistSubmissionParams): Promise<string> {
  const { confirmed, normalized, lookups, checkResult } = p;
  const [created] = await tx
    .insert(submission)
    .values({
      offerId,
      uploaderUserId: p.uploader.id,
      documentId: confirmed.documentId,
      fileSha256: confirmed.fileSha256,
      extracted: p.extraction,
      corrected: {
        issuerName: confirmed.issuerName,
        issuerEmail: normalized.issuerEmail,
        issuerWebsite: normalized.issuerWebsite,
        offerCode: normalized.offerCode,
        candidateName: confirmed.candidateName,
        role: confirmed.role,
        annualCtc: confirmed.annualCtc,
        annualFixed: confirmed.annualFixed,
        annualVariable: confirmed.annualVariable,
        offerDate: confirmed.offerDate,
      },
      checks: checkResult.checks,
      fieldResults: checkResult.fieldResults,
      explanation: p.explanation,
      matchedOfferId:
        checkResult.verificationStatus === "Verified" && lookups.matchedByCodeOffer
          ? lookups.matchedByCodeOffer.id
          : null,
    })
    .returning({ id: submission.id });
  return created.id;
}

async function openAutoCase(
  tx: Tx,
  p: PersistSubmissionParams,
  target: "uploader" | "domain",
  offerId: string,
): Promise<void> {
  const failed = p.checkResult.checks.filter((c) => !c.passed);
  const [createdCase] = await tx
    .insert(fraudCase)
    .values({
      source: "system",
      reportedByUserId: null,
      targetType: target === "domain" ? "domain" : "candidate",
      targetUserId: target === "uploader" ? p.uploader.id : null,
      targetDomain: target === "domain" ? p.normalized.issuerDomain : null,
      offerId,
      description: `Automatic case opened from submission checks (${failed.map((c) => c.code).join(", ")}).`,
      status: "reported",
    })
    .returning({ id: fraudCase.id });

  for (const chk of failed) {
    await tx.insert(caseEvidence).values({
      caseId: createdCase.id,
      documentId: p.confirmed.documentId,
      note: `${chk.code}: ${chk.detail}`,
      strength: chk.strength,
      addedBy: p.uploader.id,
    });
  }
}

/** Stores the uploaded offer, its submission, any verification request or automatic case, a notification and the audit entry in one transaction. */
export async function persistSubmission(p: PersistSubmissionParams): Promise<string> {
  return getDb().transaction(async (tx) => {
    const offerId = await insertUploadedOffer(tx, p);
    const submissionId = await insertSubmissionRow(tx, offerId, p);
    const { checkResult, lookups, normalized, confirmed } = p;

    if (checkResult.verificationStatus === "Pending Verification") {
      await tx.insert(verificationRequest).values({
        offerId,
        submissionId,
        domain: normalized.issuerDomain,
        orgId: lookups.matchedIssuerOrg?.status === "verified" ? lookups.matchedIssuerOrg.id : null,
        status: "open",
      });
    }

    if (checkResult.autoCaseTarget) {
      await openAutoCase(tx, p, checkResult.autoCaseTarget, offerId);
    }

    await tx.insert(notification).values({
      userId: p.uploader.id,
      type: "submission.checked",
      title: `Offer letter checked: ${checkResult.verificationStatus}`,
      body: `${confirmed.issuerName} — ${confirmed.role}`,
      href: `/submissions/${submissionId}`,
    });

    await appendAuditEntry(
      {
        actorUserId: p.uploader.id,
        actorRole: "candidate",
        action: "submission.checked",
        entityType: "submission",
        entityId: submissionId,
        payload: { offerId, verificationStatus: checkResult.verificationStatus },
      },
      tx,
    );

    return submissionId;
  });
}
