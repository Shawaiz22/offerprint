"use server";

import { createHash, randomBytes, randomInt, timingSafeEqual } from "node:crypto";
import { and, eq, isNull } from "drizzle-orm";
import { revalidatePath } from "next/cache";
import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { z } from "zod";
import { OTP_MAX_ATTEMPTS, OTP_RESEND_SECONDS, OTP_TTL_MIN } from "@/lib/constants";
import { classifyEmailDomain, isCollegeDomain } from "@/lib/domains/classify-email-domain";
import { appendAuditEntry } from "@/server/audit/append-audit-entry";
import { getAuth } from "@/server/auth/better-auth";
import { getSessionContext, type ActionResult } from "@/server/auth/guards";
import {
  completePendingSignup,
  startPendingSignup,
  type CompleteSignupResult,
} from "@/server/auth/pending-signup";
import { getDb } from "@/server/db";
import { offer, organization, userEmail, verification } from "@/server/db/schema";
import { sendOtpEmail } from "@/server/email/mailer";
import { checkRateLimit } from "@/server/rate-limit";

const startSignupSchema = z
  .object({
    flow: z.enum(["candidate", "staff", "org"]),
    name: z.string().trim().min(2, "Enter your full name.").max(120),
    email: z.string().trim().email("Enter a valid email address.").max(254),
    password: z.string().min(8, "Password must be at least 8 characters.").max(128),
    phone: z
      .string()
      .trim()
      .regex(/^\+?[0-9\s\-()]{8,20}$/, "Enter a valid phone number."),
    designation: z.string().trim().max(120).optional(),
    orgType: z.enum(["company", "agency", "institution"]).optional(),
    orgDisplayName: z.string().trim().max(200).optional(),
  })
  .strict();

const verifyOtpSchema = z
  .object({
    email: z.string().trim().email().max(254),
    otp: z
      .string()
      .trim()
      .regex(/^\d{6}$/, "Enter the 6-digit code."),
  })
  .strict();

const loginSchema = z
  .object({
    email: z.string().trim().email("Enter a valid email.").max(254),
    password: z.string().min(1, "Enter your password.").max(128),
    next: z.string().max(200).optional(),
  })
  .strict();

const resetRequestSchema = z
  .object({
    email: z.string().trim().email("Enter a valid email.").max(254),
  })
  .strict();

const resetConfirmSchema = z
  .object({
    email: z.string().trim().email().max(254),
    otp: z
      .string()
      .trim()
      .regex(/^\d{6}$/, "Enter the 6-digit code."),
    password: z.string().min(8, "Password must be at least 8 characters.").max(128),
  })
  .strict();

function safeNextPath(nextPath?: string): string {
  if (!nextPath || !nextPath.startsWith("/") || nextPath.startsWith("//")) {
    return "/dashboard";
  }
  return nextPath;
}

function sha256Hex(value: string): string {
  return createHash("sha256").update(value, "utf8").digest("hex");
}

/** Starts Form A (candidate/staff) or Form B (organization) signup by sending an OTP. */
export async function startSignupAction(
  _prev: ActionResult<{ message: string; email: string; collegeWarning?: string }> | null,
  formData: FormData,
): Promise<ActionResult<{ message: string; email: string; collegeWarning?: string }>> {
  const raw = {
    flow: formData.get("flow"),
    name: formData.get("name"),
    email: formData.get("email"),
    password: formData.get("password"),
    phone: formData.get("phone"),
    designation: formData.get("designation") || undefined,
    orgType: formData.get("orgType") || undefined,
    orgDisplayName: formData.get("orgDisplayName") || undefined,
  };

  const parsed = startSignupSchema.safeParse(raw);
  if (!parsed.success) {
    const first = parsed.error.issues[0];
    return {
      ok: false,
      error: {
        code: "VALIDATION_ERROR",
        message: first?.message ?? "Check the form fields.",
        field: first?.path[0] ? String(first.path[0]) : undefined,
      },
    };
  }

  if ((parsed.data.flow === "staff" || parsed.data.flow === "org") && !parsed.data.designation) {
    return {
      ok: false,
      error: {
        code: "VALIDATION_ERROR",
        message: "Enter your role or designation.",
        field: "designation",
      },
    };
  }

  if (parsed.data.flow === "org" && !parsed.data.orgType) {
    return {
      ok: false,
      error: {
        code: "VALIDATION_ERROR",
        message: "Select an organization type.",
        field: "orgType",
      },
    };
  }

  const res = await startPendingSignup(parsed.data);
  if (!res.ok) {
    return res;
  }

  return {
    ok: true,
    data: {
      message: res.data.message,
      email: parsed.data.email.toLowerCase(),
      collegeWarning: res.data.collegeWarning,
    },
  };
}

/** Completes signup after verifying the 6-digit OTP. */
export async function verifySignupOtpAction(
  _prev: ActionResult<CompleteSignupResult> | null,
  formData: FormData,
): Promise<ActionResult<CompleteSignupResult>> {
  const parsed = verifyOtpSchema.safeParse({
    email: formData.get("email"),
    otp: formData.get("otp"),
  });
  if (!parsed.success) {
    return {
      ok: false,
      error: {
        code: "VALIDATION_ERROR",
        message: parsed.error.issues[0]?.message ?? "Enter the 6-digit code.",
        field: "otp",
      },
    };
  }

  return completePendingSignup(parsed.data.email, parsed.data.otp);
}

/** Logs in a user with email and password via Better Auth. */
export async function loginAction(
  _prev: ActionResult<null> | null,
  formData: FormData,
): Promise<ActionResult<null>> {
  const parsed = loginSchema.safeParse({
    email: formData.get("email"),
    password: formData.get("password"),
    next: formData.get("next") || undefined,
  });

  if (!parsed.success) {
    const first = parsed.error.issues[0];
    return {
      ok: false,
      error: {
        code: "VALIDATION_ERROR",
        message: first?.message ?? "Enter your email and password.",
        field: first?.path[0] ? String(first.path[0]) : undefined,
      },
    };
  }

  const email = parsed.data.email.toLowerCase();
  const rl = await checkRateLimit("login", email);
  if (!rl.allowed) {
    return {
      ok: false,
      error: {
        code: "RATE_LIMITED",
        message: "Too many login attempts. Wait a few minutes and try again.",
      },
    };
  }

  try {
    const auth = getAuth();
    await auth.api.signInEmail({
      body: {
        email,
        password: parsed.data.password,
      },
      headers: await headers(),
    });
  } catch {
    return {
      ok: false,
      error: {
        code: "INVALID_CREDENTIALS",
        message: "Email or password did not match.",
      },
    };
  }

  redirect(safeNextPath(parsed.data.next));
}

/** Logs out the current user and returns to the landing page. */
export async function logoutAction(): Promise<void> {
  const auth = getAuth();
  await auth.api.signOut({
    headers: await headers(),
  });
  redirect("/");
}

/** Sends a password-reset OTP email without revealing whether the account exists. */
export async function requestPasswordResetAction(
  _prev: ActionResult<{ email: string; message: string }> | null,
  formData: FormData,
): Promise<ActionResult<{ email: string; message: string }>> {
  const parsed = resetRequestSchema.safeParse({ email: formData.get("email") });
  if (!parsed.success) {
    return {
      ok: false,
      error: { code: "VALIDATION_ERROR", message: "Enter a valid email address.", field: "email" },
    };
  }

  const email = parsed.data.email.toLowerCase();
  const rl = await checkRateLimit("otpSend", `reset:${email}`);
  if (!rl.allowed) {
    return {
      ok: false,
      error: {
        code: "RATE_LIMITED",
        message: "Too many attempts. Wait a few minutes and try again.",
      },
    };
  }

  try {
    const auth = getAuth();
    await auth.api.forgetPasswordEmailOTP({
      body: { email },
      headers: await headers(),
    });
  } catch {
    // Always return a generic message so account existence is never revealed.
  }

  return {
    ok: true,
    data: {
      email,
      message: "If an account exists for this email, we sent a 6-digit reset code.",
    },
  };
}

/** Resets password using the 6-digit email OTP. */
export async function resetPasswordAction(
  _prev: ActionResult<{ message: string }> | null,
  formData: FormData,
): Promise<ActionResult<{ message: string }>> {
  const parsed = resetConfirmSchema.safeParse({
    email: formData.get("email"),
    otp: formData.get("otp"),
    password: formData.get("password"),
  });

  if (!parsed.success) {
    const first = parsed.error.issues[0];
    return {
      ok: false,
      error: {
        code: "VALIDATION_ERROR",
        message: first?.message ?? "Check your code and new password.",
        field: first?.path[0] ? String(first.path[0]) : undefined,
      },
    };
  }

  const email = parsed.data.email.toLowerCase();
  const rl = await checkRateLimit("otpVerify", `reset:${email}`);
  if (!rl.allowed) {
    return {
      ok: false,
      error: {
        code: "RATE_LIMITED",
        message: "Too many attempts. Request a new code.",
      },
    };
  }

  try {
    const auth = getAuth();
    await auth.api.resetPasswordEmailOTP({
      body: {
        email,
        otp: parsed.data.otp,
        password: parsed.data.password,
      },
      headers: await headers(),
    });
  } catch {
    return {
      ok: false,
      error: {
        code: "RESET_FAILED",
        message: "The code was invalid or expired. Request a new code.",
      },
    };
  }

  return {
    ok: true,
    data: { message: "Password updated. You can now log in." },
  };
}

interface ExtraEmailPending {
  otpHash: string;
  attempts: number;
  lastSentAt: number;
  userId: string;
  email: string;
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

  const parsed = resetRequestSchema.safeParse({ email: formData.get("email") });
  if (!parsed.success) {
    return {
      ok: false,
      error: { code: "VALIDATION_ERROR", message: "Enter a valid email.", field: "email" },
    };
  }

  const email = parsed.data.email.toLowerCase();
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

  const rl = await checkRateLimit("otpSend", `extra:${ctx.user.id}`);
  if (!rl.allowed) {
    return {
      ok: false,
      error: { code: "RATE_LIMITED", message: "Wait a few minutes before trying again." },
    };
  }

  const db = getDb();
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

  const identifier = `extra-email:${ctx.user.id}:${sha256Hex(email)}`;
  const [existing] = await db
    .select()
    .from(verification)
    .where(eq(verification.identifier, identifier))
    .limit(1);

  const now = Date.now();
  if (existing && existing.expiresAt.getTime() > now) {
    try {
      const prev = JSON.parse(existing.value) as ExtraEmailPending;
      if (now - prev.lastSentAt < OTP_RESEND_SECONDS * 1000) {
        return {
          ok: false,
          error: {
            code: "OTP_COOLDOWN",
            message: `Wait ${OTP_RESEND_SECONDS} seconds before resending.`,
          },
        };
      }
    } catch {
      // overwrite malformed row
    }
  }

  const otp = randomInt(100_000, 1_000_000).toString();
  const payload: ExtraEmailPending = {
    otpHash: sha256Hex(otp),
    attempts: 0,
    lastSentAt: now,
    userId: ctx.user.id,
    email,
  };
  const expiresAt = new Date(now + OTP_TTL_MIN * 60_000);

  if (existing) {
    await db
      .update(verification)
      .set({ value: JSON.stringify(payload), expiresAt, updatedAt: new Date(now) })
      .where(eq(verification.id, existing.id));
  } else {
    await db.insert(verification).values({
      id: randomBytes(16).toString("hex"),
      identifier,
      value: JSON.stringify(payload),
      expiresAt,
    });
  }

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
  const identifier = `extra-email:${ctx.user.id}:${sha256Hex(email)}`;
  const [row] = await db
    .select()
    .from(verification)
    .where(eq(verification.identifier, identifier))
    .limit(1);

  if (!row || row.expiresAt.getTime() <= Date.now()) {
    if (row) {
      await db.delete(verification).where(eq(verification.id, row.id));
    }
    return {
      ok: false,
      error: { code: "OTP_EXPIRED", message: "Code expired. Request a new code." },
    };
  }

  const pending = JSON.parse(row.value) as ExtraEmailPending;
  const ok = timingSafeEqual(
    Buffer.from(sha256Hex(parsed.data.otp), "hex"),
    Buffer.from(pending.otpHash, "hex"),
  );

  if (!ok) {
    const nextAttempts = pending.attempts + 1;
    if (nextAttempts >= OTP_MAX_ATTEMPTS) {
      await db.delete(verification).where(eq(verification.id, row.id));
      return {
        ok: false,
        error: { code: "OTP_LOCKED", message: "Too many wrong codes. Request a new one." },
      };
    }
    await db
      .update(verification)
      .set({ value: JSON.stringify({ ...pending, attempts: nextAttempts }) })
      .where(eq(verification.id, row.id));
    return {
      ok: false,
      error: { code: "INVALID_OTP", message: "Incorrect code. Try again." },
    };
  }

  await db.delete(verification).where(eq(verification.id, row.id));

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
