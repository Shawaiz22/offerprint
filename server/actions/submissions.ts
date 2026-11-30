"use server";

import { and, eq } from "drizzle-orm";
import { revalidatePath } from "next/cache";
import { explainChecksWithAi } from "@/lib/ai/client";
import type { OfferCheckItem } from "@/lib/checks/run-checks";
import { getEnv } from "@/lib/env";
import { getSessionContext, type ActionResult } from "@/server/auth/guards";
import { getDb } from "@/server/db";
import { offer, submission, verificationRequest } from "@/server/db/schema";
import { sendEmail } from "@/server/email/mailer";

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
    .select({ id: verificationRequest.id, domain: verificationRequest.domain })
    .from(verificationRequest)
    .innerJoin(submission, eq(verificationRequest.submissionId, submission.id))
    .where(and(eq(verificationRequest.submissionId, submissionId), eq(submission.uploaderUserId, ctx.user.id)))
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
