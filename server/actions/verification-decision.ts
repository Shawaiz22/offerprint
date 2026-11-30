"use server";

import { and, eq } from "drizzle-orm";
import { revalidatePath } from "next/cache";
import { computeVerificationStatus, type OfferCheckItem } from "@/lib/checks/run-checks";
import { SIGNED_PAYLOAD_VERSION, signOfferPayload } from "@/lib/crypto/offer-signature";
import { getEnv } from "@/lib/env";
import { appendAuditEntry } from "@/server/audit/append-audit-entry";
import { requirePermission, type ActionResult } from "@/server/auth/guards";
import { getDb, type AppDb } from "@/server/db";
import { notification, offer, submission, verificationRequest } from "@/server/db/schema";

type Tx = Parameters<Parameters<AppDb["transaction"]>[0]>[0];
type OfferRow = typeof offer.$inferSelect;
type SubmissionRow = typeof submission.$inferSelect;
type RequestRow = typeof verificationRequest.$inferSelect;
type Decision = "confirmed" | "rejected";

interface DecisionContext {
  org: { id: string; displayName: string; primaryDomain: string };
  off: OfferRow;
  sub: SubmissionRow;
  vr: RequestRow;
  reason: string;
}

const ALL_FIELDS_VERIFIED = {
  issuerName: "verified",
  candidateName: "verified",
  role: "verified",
  annualCtc: "verified",
  annualFixed: "verified",
  annualVariable: "verified",
  offerDate: "verified",
  joiningDate: "verified",
};

/** Signs the offer as issued by the confirming org and marks every field verified. */
async function applyConfirmation(tx: Tx, d: DecisionContext): Promise<void> {
  const { org, off } = d;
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
    getEnv().OFFERPRINT_SIGNING_PRIVATE_KEY,
  );

  await tx
    .update(offer)
    .set({
      orgId: org.id,
      issuerNameAtIssue: org.displayName,
      verificationStatus: "Verified",
      signature,
      signedPayloadVersion: SIGNED_PAYLOAD_VERSION,
      sentAt: new Date(),
    })
    .where(eq(offer.id, off.id));

  await tx.update(submission).set({ fieldResults: ALL_FIELDS_VERIFIED }).where(eq(submission.id, d.sub.id));
}

/** Records the issuer's proven rejection as a failed check and recomputes the status with code. */
async function applyRejection(tx: Tx, d: DecisionContext): Promise<void> {
  const { org, off, sub, vr, reason } = d;
  const nextChecks: OfferCheckItem[] = [
    ...((sub.checks as OfferCheckItem[]) ?? []),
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

  await tx.update(offer).set({ verificationStatus: nextStatus, statusReason: reason }).where(eq(offer.id, off.id));
  await tx.update(submission).set({ checks: nextChecks }).where(eq(submission.id, sub.id));
}

async function notifyCandidate(tx: Tx, d: DecisionContext, decision: Decision): Promise<void> {
  if (!d.off.candidateUserId) {
    return;
  }
  const confirmed = decision === "confirmed";
  await tx.insert(notification).values({
    userId: d.off.candidateUserId,
    type: `verification.${decision}`,
    title: confirmed
      ? `${d.org.displayName} verified your offer letter`
      : `${d.org.displayName} rejected your verification request`,
    body: confirmed ? `${d.off.role} is now Verified.` : `Reason: ${d.reason}`,
    href: `/submissions/${d.sub.id}`,
  });
}

type DecisionForm = { ok: true; requestId: string; decision: Decision; reason: string } | { ok: false; error: { code: string; message: string } };

function readDecisionForm(formData: FormData): DecisionForm {
  const requestId = String(formData.get("requestId") ?? "");
  const decision = String(formData.get("decision") ?? "");
  const reason = String(formData.get("reason") ?? "").trim().slice(0, 300);

  if (!requestId || (decision !== "confirmed" && decision !== "rejected")) {
    return { ok: false, error: { code: "VALIDATION_ERROR", message: "Invalid decision." } };
  }
  if (decision === "rejected" && reason.length < 3) {
    return { ok: false, error: { code: "REASON_REQUIRED", message: "Enter a rejection reason." } };
  }
  return { ok: true, requestId, decision, reason };
}

/** Loads an open request owned by the org, with its offer and submission; null when any is missing. */
async function loadOpenRequest(
  orgId: string,
  requestId: string,
): Promise<{ vr: RequestRow; off: OfferRow; sub: SubmissionRow } | { error: string }> {
  const db = getDb();
  const [vr] = await db
    .select()
    .from(verificationRequest)
    .where(
      and(
        eq(verificationRequest.id, requestId),
        eq(verificationRequest.orgId, orgId),
        eq(verificationRequest.status, "open"),
      ),
    )
    .limit(1);
  if (!vr) {
    return { error: "Open verification request not found." };
  }

  const [off] = await db.select().from(offer).where(eq(offer.id, vr.offerId)).limit(1);
  const [sub] = await db.select().from(submission).where(eq(submission.id, vr.submissionId)).limit(1);
  if (!off || !sub) {
    return { error: "Offer not found." };
  }
  return { vr, off, sub };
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

  const form = readDecisionForm(formData);
  if (!form.ok) {
    return form;
  }
  const { decision, reason } = form;

  const loaded = await loadOpenRequest(org.id, form.requestId);
  if ("error" in loaded) {
    return { ok: false, error: { code: "NOT_FOUND", message: loaded.error } };
  }
  const { vr, off, sub } = loaded;

  const decisionContext: DecisionContext = { org, off, sub, vr, reason };
  await getDb().transaction(async (tx) => {
    await tx
      .update(verificationRequest)
      .set({ status: decision, decidedBy: mem.id, decisionReason: reason || null })
      .where(eq(verificationRequest.id, vr.id));

    if (decision === "confirmed") {
      await applyConfirmation(tx, decisionContext);
    } else {
      await applyRejection(tx, decisionContext);
    }
    await notifyCandidate(tx, decisionContext, decision);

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
