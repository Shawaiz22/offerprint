"use server";

import { eq } from "drizzle-orm";
import { revalidatePath } from "next/cache";
import { z } from "zod";
import { CONSENT_FIELDS } from "@/lib/consent/fields";
import { CONSENT_DEFAULT_DAYS } from "@/lib/constants";
import { getEnv } from "@/lib/env";
import { appendAuditEntry } from "@/server/audit/append-audit-entry";
import { requirePermission, type ActionResult } from "@/server/auth/guards";
import { readConsentFields } from "@/server/consent/form-input";
import { getDb } from "@/server/db";
import { consentRequest, notification, userEmail } from "@/server/db/schema";
import { sendEmail } from "@/server/email/mailer";
import { checkRateLimit } from "@/server/rate-limit";

const requestConsentSchema = z
  .object({
    candidateEmail: z.string().trim().email().max(254),
    purpose: z.string().trim().min(3, "Enter a purpose.").max(200),
    fields: z.array(z.enum(CONSENT_FIELDS)).min(1, "Select at least one field."),
  })
  .strict();

/** Tells the candidate about the request in app (when they have an account) and by email (except .example addresses). */
async function notifyCandidate(params: {
  linkedUserId: string | null;
  email: string;
  orgName: string;
  purpose: string;
}): Promise<void> {
  if (params.linkedUserId) {
    await getDb().insert(notification).values({
      userId: params.linkedUserId,
      type: "consent.requested",
      title: `${params.orgName} asked to view offer details`,
      body: `Purpose: ${params.purpose}`,
      href: "/candidate?tab=requests",
    });
  }

  if (!params.email.endsWith(".example")) {
    await sendEmail({
      to: params.email,
      subject: `${params.orgName} requested access on Offerprint`,
      text: `${params.orgName} requested to view selected offer details on Offerprint. Log in to review or decline: ${getEnv().APP_URL.replace(/\/$/, "")}/login`,
    }).catch(() => undefined);
  }
}

/** Sends a consent request to a candidate email. Always returns "Request sent" to protect privacy. */
export async function requestConsentAction(
  _prev: ActionResult<{ message: string }> | null,
  formData: FormData,
): Promise<ActionResult<{ message: string }>> {
  const permRes = await requirePermission("check_candidates");
  if (!permRes.ok) {
    return permRes;
  }
  const ctx = permRes.data;
  const org = ctx.organization;
  const mem = ctx.membership;
  if (!org || !mem) {
    return { ok: false, error: { code: "NO_ORG", message: "No organization." } };
  }

  const rl = await checkRateLimit("consentRequest", org.id);
  if (!rl.allowed) {
    return {
      ok: false,
      error: { code: "RATE_LIMITED", message: "Too many consent requests. Wait a few minutes." },
    };
  }

  const parsed = requestConsentSchema.safeParse({
    candidateEmail: formData.get("candidateEmail"),
    purpose: formData.get("purpose"),
    fields: readConsentFields(formData),
  });
  if (!parsed.success) {
    return {
      ok: false,
      error: {
        code: "VALIDATION_ERROR",
        message: parsed.error.issues[0]?.message ?? "Check candidate email, fields, and purpose.",
      },
    };
  }

  const email = parsed.data.candidateEmail.toLowerCase();
  const db = getDb();
  const [linkedEmail] = await db
    .select({ userId: userEmail.userId })
    .from(userEmail)
    .where(eq(userEmail.email, email))
    .limit(1);

  const [req] = await db
    .insert(consentRequest)
    .values({
      requesterMembershipId: mem.id,
      requesterOrgId: org.id,
      candidateEmail: email,
      candidateUserId: linkedEmail?.userId ?? null,
      requestedFields: parsed.data.fields,
      purpose: parsed.data.purpose,
      status: "pending",
      expiresAt: new Date(Date.now() + CONSENT_DEFAULT_DAYS * 24 * 60 * 60_000),
    })
    .returning({ id: consentRequest.id });

  await notifyCandidate({
    linkedUserId: linkedEmail?.userId ?? null,
    email,
    orgName: org.displayName,
    purpose: parsed.data.purpose,
  });

  await appendAuditEntry({
    actorUserId: ctx.user.id,
    actorRole: mem.role,
    action: "consent.requested",
    entityType: "consent_request",
    entityId: req.id,
    payload: { orgId: org.id, fields: parsed.data.fields },
  });

  revalidatePath("/hr/checks");
  return { ok: true, data: { message: "Request sent." } };
}
