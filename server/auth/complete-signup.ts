import "server-only";
import { and, eq, isNull } from "drizzle-orm";
import { headers } from "next/headers";
import { OTP_MAX_ATTEMPTS } from "@/lib/constants";
import { otpMatches } from "@/lib/auth/otp";
import { hashPhone } from "@/lib/crypto/phone-hash";
import { classifyEmailDomain, isCollegeDomain } from "@/lib/domains/classify-email-domain";
import { getEnv } from "@/lib/env";
import { appendAuditEntry } from "@/server/audit/append-audit-entry";
import { getAuth } from "@/server/auth/better-auth";
import type { ActionResult } from "@/server/auth/guards";
import { pendingIdentifier, type PendingSignupPayload } from "@/server/auth/pending-record";
import { registerOrganizationClaim, requestStaffAccess } from "@/server/auth/signup-outcomes";
import { getDb, type AppDb } from "@/server/db";
import { offer, user, userEmail, verification } from "@/server/db/schema";
import { checkRateLimit } from "@/server/rate-limit";

export interface CompleteSignupResult {
  message: string;
  redirectTo: string;
  showRegisterOrgLink?: boolean;
  waitingVerificationCount?: number;
}

type VerifiedPending = { pending: PendingSignupPayload };

function lockedFailure(): ActionResult<never> {
  return {
    ok: false,
    error: { code: "OTP_LOCKED", message: "Too many wrong codes. Start signup again." },
  };
}

async function checkPendingOtp(
  db: AppDb,
  email: string,
  otp: string,
): Promise<ActionResult<VerifiedPending>> {
  const [row] = await db
    .select()
    .from(verification)
    .where(eq(verification.identifier, pendingIdentifier(email)))
    .limit(1);

  if (!row || row.expiresAt.getTime() <= Date.now()) {
    if (row) {
      await db.delete(verification).where(eq(verification.id, row.id));
    }
    return {
      ok: false,
      error: {
        code: "OTP_EXPIRED",
        message: "This code has expired or does not exist. Start signup again.",
      },
    };
  }

  const pending = JSON.parse(row.value) as PendingSignupPayload;
  if (pending.attempts >= OTP_MAX_ATTEMPTS) {
    await db.delete(verification).where(eq(verification.id, row.id));
    return lockedFailure();
  }

  if (!otpMatches(otp, pending.otpHash)) {
    const nextAttempts = pending.attempts + 1;
    if (nextAttempts >= OTP_MAX_ATTEMPTS) {
      await db.delete(verification).where(eq(verification.id, row.id));
      return lockedFailure();
    }
    await db
      .update(verification)
      .set({ value: JSON.stringify({ ...pending, attempts: nextAttempts }), updatedAt: new Date() })
      .where(eq(verification.id, row.id));
    return {
      ok: false,
      error: {
        code: "INVALID_OTP",
        message: `Incorrect code. ${OTP_MAX_ATTEMPTS - nextAttempts} attempts left.`,
      },
    };
  }

  await db.delete(verification).where(eq(verification.id, row.id));
  return { ok: true, data: { pending } };
}

function emailKindFor(pending: PendingSignupPayload, domain: string): "college" | "personal" | "work" {
  if (pending.flow !== "candidate") {
    return "work";
  }
  return isCollegeDomain(domain) ? "college" : "personal";
}

async function createAccount(
  db: AppDb,
  pending: PendingSignupPayload,
  domain: string,
): Promise<ActionResult<{ userId: string }>> {
  const [existingUser] = await db
    .select({ id: user.id })
    .from(user)
    .where(eq(user.email, pending.email))
    .limit(1);
  if (existingUser) {
    return {
      ok: false,
      error: { code: "ACCOUNT_EXISTS", message: "An account with this email exists. Log in." },
    };
  }

  const kind = pending.flow === "candidate" ? "candidate" : "staff";
  const created = await getAuth().api.signUpEmail({
    body: {
      name: pending.name,
      email: pending.email,
      password: pending.password,
      kind,
      phone: pending.phone,
      phoneHash: hashPhone(pending.phone, getEnv().PHONE_HASH_PEPPER),
      designation: pending.designation ?? undefined,
      isDemo: false,
    },
    headers: await headers(),
  });
  if (!created?.user?.id) {
    return {
      ok: false,
      error: { code: "SIGNUP_FAILED", message: "Could not create your account. Try again." },
    };
  }

  const userId = created.user.id;
  await db.update(user).set({ emailVerified: true }).where(eq(user.id, userId));
  await db.insert(userEmail).values({
    userId,
    email: pending.email,
    kind: emailKindFor(pending, domain),
    verifiedAt: new Date(),
  });
  await appendAuditEntry({
    actorUserId: userId,
    actorRole: kind,
    action: "user.registered",
    entityType: "user",
    entityId: userId,
    payload: { kind },
  });
  return { ok: true, data: { userId } };
}

/** Verifies the signup OTP, creates the user account, and executes post-OTP linking. */
export async function completePendingSignup(
  emailInput: string,
  otpInput: string,
): Promise<ActionResult<CompleteSignupResult>> {
  const email = emailInput.trim().toLowerCase();

  const rl = await checkRateLimit("otpVerify", email);
  if (!rl.allowed) {
    return {
      ok: false,
      error: {
        code: "RATE_LIMITED",
        message: "Too many verification attempts. Start signup again.",
      },
    };
  }

  const db = getDb();
  const checked = await checkPendingOtp(db, email, otpInput.trim());
  if (!checked.ok) {
    return checked;
  }
  const { pending } = checked.data;

  const domain = classifyEmailDomain(pending.email).registrableDomain ?? "";
  const account = await createAccount(db, pending, domain);
  if (!account.ok) {
    return account;
  }
  const { userId } = account.data;

  if (pending.flow === "candidate") {
    await db
      .update(offer)
      .set({ candidateUserId: userId })
      .where(and(eq(offer.candidateEmail, pending.email), isNull(offer.candidateUserId)));
    return {
      ok: true,
      data: {
        message: "Account created. Log in to view your offers.",
        redirectTo: "/login?verified=1",
      },
    };
  }

  if (pending.flow === "staff") {
    return requestStaffAccess(db, { userId, domain });
  }
  return registerOrganizationClaim(db, { userId, domain, pending });
}
