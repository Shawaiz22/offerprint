"use server";

import { randomBytes } from "node:crypto";
import { and, eq, isNull } from "drizzle-orm";
import { revalidatePath } from "next/cache";
import { OTP_RESEND_SECONDS, OTP_TTL_MIN } from "@/lib/constants";
import { generateOtp, isWithinResendCooldown, sha256Hex } from "@/lib/auth/otp";
import { emailOnlySchema, verifyOtpSchema } from "@/lib/auth/schemas";
import {
  classifyEmailDomain,
  isCollegeDomain,
} from "@/lib/domains/classify-email-domain";
import { appendAuditEntry } from "@/server/audit/append-audit-entry";
import {
  consumeExtraEmailOtp,
  extraEmailIdentifier,
  type ExtraEmailPending,
} from "@/server/auth/extra-email-otp";
import { getSessionContext, type ActionResult } from "@/server/auth/guards";
import { getDb, type AppDb } from "@/server/db";
import { offer, organization, userEmail, verification } from "@/server/db/schema";
import { sendOtpEmail } from "@/server/email/mailer";
import { checkRateLimit } from "@/server/rate-limit";

async function saveExtraPending(
  db: AppDb,
  row: { existingId: string | undefined; identifier: string; value: string; now: number },
): Promise<void> {
  const expiresAt = new Date(row.now + OTP_TTL_MIN * 60_000);
  if (row.existingId) {
    await db
      .update(verification)
      .set({ value: row.value, expiresAt, updatedAt: new Date(row.now) })
      .where(eq(verification.id, row.existingId));
    return;
  }
  await db.insert(verification).values({
    id: randomBytes(16).toString("hex"),
    identifier: row.identifier,
    value: row.value,
    expiresAt,
  });
}

async function precheckNewExtraEmail(
  db: AppDb,
  target: { userId: string; email: string },
): Promise<ActionResult<null>> {
  const { userId, email } = target;
  const domainClass = classifyEmailDomain(email);
  if (domainClass.kind === "invalid" || domainClass.kind === "disposable") {
    return {
      ok: false,
      error: {
        code: "INVALID_EMAIL",
        message: "Enter a valid non-disposable email address.",
        field: "email",
      },
    };
  }

  const rl = await checkRateLimit("otpSend", `extra:${userId}`);
  if (!rl.allowed) {
    return {
      ok: false,
      error: { code: "RATE_LIMITED", message: "Wait a few minutes before trying again." },
    };
  }

  const [alreadyUsed] = await db
    .select({ id: userEmail.id })
    .from(userEmail)
    .where(eq(userEmail.email, email))
    .limit(1);
  if (alreadyUsed) {
    return {
      ok: false,
      error: {
        code: "EMAIL_TAKEN",
        message: "This email is already linked to an account.",
        field: "email",
      },
    };
  }
  return { ok: true, data: null };
}

/** Sends an OTP to add an extra email address to a candidate account. */
export async function sendExtraEmailOtpAction(
  _prev: ActionResult<{ email: string; message: string }> | null,
  formData: FormData,
): Promise<ActionResult<{ email: string; message: string }>> {
  const ctx = await getSessionContext();
  if (!ctx || ctx.user.kind !== "candidate") {
    return {
      ok: false,
      error: { code: "FORBIDDEN", message: "Only candidates can manage extra emails." },
    };
  }

  const parsed = emailOnlySchema.safeParse({ email: formData.get("email") });
  if (!parsed.success) {
    return {
      ok: false,
      error: { code: "VALIDATION_ERROR", message: "Enter a valid email.", field: "email" },
    };
  }

  const email = parsed.data.email.toLowerCase();
  const db = getDb();
  const precheck = await precheckNewExtraEmail(db, { userId: ctx.user.id, email });
  if (!precheck.ok) {
    return precheck;
  }

  const identifier = extraEmailIdentifier(ctx.user.id, email);
  const [existing] = await db
    .select()
    .from(verification)
    .where(eq(verification.identifier, identifier))
    .limit(1);

  const now = Date.now();
  if (
    existing &&
    existing.expiresAt.getTime() > now &&
    isWithinResendCooldown(existing.value, now, OTP_RESEND_SECONDS)
  ) {
    return {
      ok: false,
      error: {
        code: "OTP_COOLDOWN",
        message: `Wait ${OTP_RESEND_SECONDS} seconds before resending.`,
      },
    };
  }

  const otp = generateOtp();
  const payload: ExtraEmailPending = {
    otpHash: sha256Hex(otp),
    attempts: 0,
    lastSentAt: now,
    userId: ctx.user.id,
    email,
  };
  await saveExtraPending(db, {
    existingId: existing?.id,
    identifier,
    value: JSON.stringify(payload),
    now,
  });

  await sendOtpEmail({ to: email, otp, purpose: "extra_email" });

  return {
    ok: true,
    data: { email, message: "We sent a 6-digit code to this email." },
  };
}

/** Verifies the extra-email OTP, links existing offers, and surfaces college placement notice if applicable. */
export async function verifyExtraEmailOtpAction(
  _prev: ActionResult<{ message: string; collegeNotice?: string }> | null,
  formData: FormData,
): Promise<ActionResult<{ message: string; collegeNotice?: string }>> {
  const ctx = await getSessionContext();
  if (!ctx || ctx.user.kind !== "candidate") {
    return {
      ok: false,
      error: { code: "FORBIDDEN", message: "Only candidates can verify extra emails." },
    };
  }

  const parsed = verifyOtpSchema.safeParse({
    email: formData.get("email"),
    otp: formData.get("otp"),
  });
  if (!parsed.success) {
    return {
      ok: false,
      error: { code: "VALIDATION_ERROR", message: "Enter the 6-digit code.", field: "otp" },
    };
  }

  const email = parsed.data.email.toLowerCase();
  const rl = await checkRateLimit("otpVerify", `extra:${ctx.user.id}`);
  if (!rl.allowed) {
    return {
      ok: false,
      error: { code: "RATE_LIMITED", message: "Too many attempts. Request a new code." },
    };
  }

  const db = getDb();
  const consumed = await consumeExtraEmailOtp(
    db,
    extraEmailIdentifier(ctx.user.id, email),
    parsed.data.otp,
  );
  if (!consumed.ok) {
    return consumed;
  }

  const domain = classifyEmailDomain(email).registrableDomain ?? "";
  const [instOrg] = await db
    .select({ id: organization.id, type: organization.type })
    .from(organization)
    .where(and(eq(organization.primaryDomain, domain), eq(organization.status, "verified")))
    .limit(1);

  const isInstitution = instOrg?.type === "institution" || isCollegeDomain(domain);
  const emailKind = isInstitution ? "college" : "personal";

  await db.insert(userEmail).values({
    userId: ctx.user.id,
    email,
    kind: emailKind,
    verifiedAt: new Date(),
  });

  await db
    .update(offer)
    .set({ candidateUserId: ctx.user.id })
    .where(and(eq(offer.candidateEmail, email), isNull(offer.candidateUserId)));

  await appendAuditEntry({
    actorUserId: ctx.user.id,
    actorRole: "candidate",
    action: "candidate.email_added",
    entityType: "user",
    entityId: ctx.user.id,
    payload: { kind: emailKind },
  });

  revalidatePath("/settings");

  return {
    ok: true,
    data: {
      message: "Email verified and linked to your account.",
      collegeNotice: isInstitution
        ? "Your college placement cell can see your offer status and company, not your salary."
        : undefined,
    },
  };
}

/** Removes a non-primary extra email from the candidate's account. */
export async function removeExtraEmailAction(formData: FormData): Promise<ActionResult<null>> {
  const ctx = await getSessionContext();
  if (!ctx || ctx.user.kind !== "candidate") {
    return { ok: false, error: { code: "FORBIDDEN", message: "Access denied." } };
  }

  const emailId = String(formData.get("emailId") ?? "");
  if (!emailId) {
    return { ok: false, error: { code: "VALIDATION_ERROR", message: "Missing email ID." } };
  }

  const db = getDb();
  const [target] = await db
    .select()
    .from(userEmail)
    .where(and(eq(userEmail.id, emailId), eq(userEmail.userId, ctx.user.id)))
    .limit(1);
  if (!target) {
    return { ok: false, error: { code: "NOT_FOUND", message: "Email not found." } };
  }
  if (target.email === ctx.user.email) {
    return {
      ok: false,
      error: { code: "PRIMARY_EMAIL", message: "You cannot remove your primary login email." },
    };
  }

  await db.delete(userEmail).where(eq(userEmail.id, target.id));
  revalidatePath("/settings");
  return { ok: true, data: null };
}
