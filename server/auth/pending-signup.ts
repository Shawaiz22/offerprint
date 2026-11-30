import "server-only";
import { randomBytes } from "node:crypto";
import { eq } from "drizzle-orm";
import { headers } from "next/headers";
import { OTP_RESEND_SECONDS, OTP_TTL_MIN } from "@/lib/constants";
import { generateOtp, isWithinResendCooldown, sha256Hex } from "@/lib/auth/otp";
import { evaluateSignupEmail, type SignupFlow } from "@/lib/auth/signup-email-rules";
import { classifyEmailDomain } from "@/lib/domains/classify-email-domain";
import type { ActionResult } from "@/server/auth/guards";
import {
  pendingIdentifier,
  type OrgTypeInput,
  type PendingSignupPayload,
} from "@/server/auth/pending-record";
import { getDb, type AppDb } from "@/server/db";
import { verification } from "@/server/db/schema";
import { checkMx } from "@/server/domains/check-mx";
import { sendOtpEmail } from "@/server/email/mailer";
import { checkRateLimit } from "@/server/rate-limit";

export interface StartSignupInput {
  flow: SignupFlow;
  name: string;
  email: string;
  password: string;
  phone: string;
  designation?: string;
  orgType?: OrgTypeInput;
  orgDisplayName?: string;
}

async function getClientIp(): Promise<string> {
  const h = await headers();
  const forwarded = h.get("x-forwarded-for");
  if (forwarded) {
    return forwarded.split(",")[0]?.trim() || "unknown";
  }
  return h.get("x-real-ip") || "unknown";
}

function buildPayload(input: StartSignupInput, email: string, otp: string, now: number): PendingSignupPayload {
  return {
    otpHash: sha256Hex(otp),
    attempts: 0,
    lastSentAt: now,
    flow: input.flow,
    name: input.name.trim(),
    email,
    password: input.password,
    phone: input.phone.trim(),
    designation: input.designation?.trim() || null,
    orgType: input.orgType ?? null,
    orgDisplayName: input.orgDisplayName?.trim() || null,
  };
}

async function savePending(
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

/** Validates signup inputs, enforces domain/MX rules, and sends a 6-digit OTP before creating any account. */
export async function startPendingSignup(
  input: StartSignupInput,
): Promise<ActionResult<{ message: string; collegeWarning?: string }>> {
  const email = input.email.trim().toLowerCase();
  const ip = await getClientIp();

  const [ipRl, emailRl] = await Promise.all([
    checkRateLimit("signup", ip),
    checkRateLimit("otpSend", email),
  ]);
  if (!ipRl.allowed || !emailRl.allowed) {
    return {
      ok: false,
      error: {
        code: "RATE_LIMITED",
        message: "Too many attempts. Wait a few minutes and try again.",
      },
    };
  }

  const domainClass = classifyEmailDomain(email);
  const decision = evaluateSignupEmail(input.flow, domainClass);
  if (!decision.ok) {
    return decision;
  }
  if (decision.requiresMxCheck && domainClass.registrableDomain) {
    const hasMx = await checkMx(domainClass.registrableDomain);
    if (!hasMx) {
      return {
        ok: false,
        error: {
          code: "NO_MX_RECORD",
          message: "This domain cannot receive email (no MX records found).",
          field: "email",
        },
      };
    }
  }

  const db = getDb();
  const identifier = pendingIdentifier(email);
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
        message: `Wait ${OTP_RESEND_SECONDS} seconds before requesting another code.`,
      },
    };
  }

  const otp = generateOtp();
  const value = JSON.stringify(buildPayload(input, email, otp, now));
  await savePending(db, { existingId: existing?.id, identifier, value, now });

  await sendOtpEmail({ to: email, otp, purpose: "signup" });

  return {
    ok: true,
    data: {
      message: "We sent a 6-digit verification code to your email.",
      collegeWarning: decision.collegeWarning,
    },
  };
}
