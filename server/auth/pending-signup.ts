import "server-only";
import { createHash, randomBytes, randomInt, timingSafeEqual } from "node:crypto";
import { and, count, eq, isNull } from "drizzle-orm";
import { headers } from "next/headers";
import {
  CLAIM_EXPIRY_DAYS,
  OTP_MAX_ATTEMPTS,
  OTP_RESEND_SECONDS,
  OTP_TTL_MIN,
} from "@/lib/constants";
import { hashPhone } from "@/lib/crypto/phone-hash";
import {
  classifyEmailDomain,
  isCollegeDomain,
} from "@/lib/domains/classify-email-domain";
import { getEnv } from "@/lib/env";
import { appendAuditEntry } from "@/server/audit/append-audit-entry";
import { getAuth } from "@/server/auth/better-auth";
import type { ActionResult } from "@/server/auth/guards";
import { getDb } from "@/server/db";
import {
  membership,
  offer,
  organization,
  orgClaim,
  user,
  userEmail,
  verification,
  verificationRequest,
} from "@/server/db/schema";
import { checkMx } from "@/server/domains/check-mx";
import { sendOtpEmail } from "@/server/email/mailer";
import { checkRateLimit } from "@/server/rate-limit";

export type SignupFlow = "candidate" | "staff" | "org";
export type OrgTypeInput = "company" | "agency" | "institution";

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

interface PendingSignupPayload {
  otpHash: string;
  attempts: number;
  lastSentAt: number;
  flow: SignupFlow;
  name: string;
  email: string;
  password: string;
  phone: string;
  designation: string | null;
  orgType: OrgTypeInput | null;
  orgDisplayName: string | null;
}

function sha256Hex(value: string): string {
  return createHash("sha256").update(value, "utf8").digest("hex");
}

function pendingIdentifier(email: string): string {
  return `pending-signup:${sha256Hex(email.trim().toLowerCase())}`;
}

async function getClientIp(): Promise<string> {
  const h = await headers();
  const forwarded = h.get("x-forwarded-for");
  if (forwarded) {
    return forwarded.split(",")[0]?.trim() || "unknown";
  }
  return h.get("x-real-ip") || "unknown";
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
  if (domainClass.kind === "invalid") {
    return {
      ok: false,
      error: { code: "INVALID_EMAIL", message: "Enter a valid email address.", field: "email" },
    };
  }

  let collegeWarning: string | undefined;
  if (input.flow === "candidate") {
    if (isCollegeDomain(domainClass.registrableDomain)) {
      collegeWarning =
        "You may lose this inbox when you leave. Use a personal email to log in, and add this one later as an extra email.";
    }
  } else {
    if (domainClass.kind === "disposable") {
      return {
        ok: false,
        error: {
          code: "DISPOSABLE_EMAIL",
          message: "Disposable email addresses are not allowed for staff or company accounts.",
          field: "email",
        },
      };
    }
    if (domainClass.kind === "free") {
      return {
        ok: false,
        error: {
          code: "FREE_EMAIL_NOT_ALLOWED",
          message: "Use your work email address. Free email providers cannot register as staff.",
          field: "email",
        },
      };
    }
    if (domainClass.kind === "typo") {
      return {
        ok: false,
        error: {
          code: "TYPO_DOMAIN",
          message: `Check your email domain. Did you mean ${domainClass.suggestion}?`,
          field: "email",
        },
      };
    }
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
  if (existing && existing.expiresAt.getTime() > now) {
    try {
      const prev = JSON.parse(existing.value) as PendingSignupPayload;
      if (now - prev.lastSentAt < OTP_RESEND_SECONDS * 1000) {
        return {
          ok: false,
          error: {
            code: "OTP_COOLDOWN",
            message: `Wait ${OTP_RESEND_SECONDS} seconds before requesting another code.`,
          },
        };
      }
    } catch {
      // ignore malformed pending payload and overwrite
    }
  }

  const otp = randomInt(100_000, 1_000_000).toString();
  const payload: PendingSignupPayload = {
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

  const expiresAt = new Date(now + OTP_TTL_MIN * 60_000);
  if (existing) {
    await db
      .update(verification)
      .set({
        value: JSON.stringify(payload),
        expiresAt,
        updatedAt: new Date(now),
      })
      .where(eq(verification.id, existing.id));
  } else {
    await db.insert(verification).values({
      id: randomBytes(16).toString("hex"),
      identifier,
      value: JSON.stringify(payload),
      expiresAt,
    });
  }

  await sendOtpEmail({ to: email, otp, purpose: "signup" });

  return {
    ok: true,
    data: {
      message: "We sent a 6-digit verification code to your email.",
      collegeWarning,
    },
  };
}

export interface CompleteSignupResult {
  message: string;
  redirectTo: string;
  showRegisterOrgLink?: boolean;
  waitingVerificationCount?: number;
}

/** Verifies the signup OTP, creates the user account, and executes post-OTP linking. */
export async function completePendingSignup(
  emailInput: string,
  otpInput: string,
): Promise<ActionResult<CompleteSignupResult>> {
  const email = emailInput.trim().toLowerCase();
  const otp = otpInput.trim();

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
  const identifier = pendingIdentifier(email);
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
      error: {
        code: "OTP_EXPIRED",
        message: "This code has expired or does not exist. Start signup again.",
      },
    };
  }

  const pending = JSON.parse(row.value) as PendingSignupPayload;
  if (pending.attempts >= OTP_MAX_ATTEMPTS) {
    await db.delete(verification).where(eq(verification.id, row.id));
    return {
      ok: false,
      error: {
        code: "OTP_LOCKED",
        message: "Too many wrong codes. Start signup again.",
      },
    };
  }

  const submittedHash = Buffer.from(sha256Hex(otp), "hex");
  const expectedHash = Buffer.from(pending.otpHash, "hex");
  const matches =
    submittedHash.length === expectedHash.length &&
    timingSafeEqual(submittedHash, expectedHash);

  if (!matches) {
    const nextAttempts = pending.attempts + 1;
    if (nextAttempts >= OTP_MAX_ATTEMPTS) {
      await db.delete(verification).where(eq(verification.id, row.id));
      return {
        ok: false,
        error: {
          code: "OTP_LOCKED",
          message: "Too many wrong codes. Start signup again.",
        },
      };
    }
    await db
      .update(verification)
      .set({
        value: JSON.stringify({ ...pending, attempts: nextAttempts }),
        updatedAt: new Date(),
      })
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

  const [existingUser] = await db
    .select({ id: user.id })
    .from(user)
    .where(eq(user.email, pending.email))
    .limit(1);

  if (existingUser) {
    return {
      ok: false,
      error: {
        code: "ACCOUNT_EXISTS",
        message: "An account with this email exists. Log in.",
      },
    };
  }

  const env = getEnv();
  const phoneHash = hashPhone(pending.phone, env.PHONE_HASH_PEPPER);
  const kind = pending.flow === "candidate" ? "candidate" : "staff";
  const domainClass = classifyEmailDomain(pending.email);
  const domain = domainClass.registrableDomain ?? "";

  const auth = getAuth();
  const created = await auth.api.signUpEmail({
    body: {
      name: pending.name,
      email: pending.email,
      password: pending.password,
      kind,
      phone: pending.phone,
      phoneHash,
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

  const emailKind =
    pending.flow === "candidate"
      ? isCollegeDomain(domain)
        ? "college"
        : "personal"
      : "work";

  await db.insert(userEmail).values({
    userId,
    email: pending.email,
    kind: emailKind,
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

  const [existingOrg] = await db
    .select()
    .from(organization)
    .where(eq(organization.primaryDomain, domain))
    .limit(1);

  const [waitingReqCount] = await db
    .select({ value: count() })
    .from(verificationRequest)
    .where(and(eq(verificationRequest.domain, domain), eq(verificationRequest.status, "open")));

  const waitingVerificationCount = Number(waitingReqCount?.value ?? 0);

  if (pending.flow === "staff") {
    if (!existingOrg) {
      return {
        ok: true,
        data: {
          message: `Nobody from ${domain} has registered yet. Ask your company admin to register, or register your company yourself.`,
          redirectTo: "/login?verified=1",
          showRegisterOrgLink: true,
          waitingVerificationCount,
        },
      };
    }

    await db.insert(membership).values({
      orgId: existingOrg.id,
      userId,
      role: "member",
      permissions: [],
      status: "pending",
    });

    if (existingOrg.status === "verified") {
      return {
        ok: true,
        data: {
          message: `Request sent to ${existingOrg.displayName}'s admin. You'll get access once approved.`,
          redirectTo: "/login?verified=1",
          waitingVerificationCount,
        },
      };
    }

    return {
      ok: true,
      data: {
        message: `${existingOrg.displayName} is still being verified. Your request reaches its admin once it's approved.`,
        redirectTo: "/login?verified=1",
        waitingVerificationCount,
      },
    };
  }

  // Form B: Register organization
  if (existingOrg && existingOrg.status === "verified") {
    return {
      ok: false,
      error: {
        code: "ORG_ALREADY_VERIFIED",
        message: `${existingOrg.displayName} is already on Offerprint. Ask your company admin to add you.`,
      },
    };
  }

  let orgId = existingOrg?.id;
  if (!orgId) {
    const [newOrg] = await db
      .insert(organization)
      .values({
        type: pending.orgType ?? "company",
        displayName: pending.orgDisplayName || domain,
        primaryDomain: domain,
        status: "pending",
      })
      .returning({ id: organization.id });
    orgId = newOrg.id;
  }

  const expiresAt = new Date(Date.now() + CLAIM_EXPIRY_DAYS * 24 * 60 * 60_000);
  const [claim] = await db
    .insert(orgClaim)
    .values({
      kind: "new_org",
      domain,
      orgId,
      claimantUserId: userId,
      status: "pending",
      dnsToken: randomBytes(16).toString("hex"),
      expiresAt,
    })
    .returning({ id: orgClaim.id });

  await appendAuditEntry({
    actorUserId: userId,
    actorRole: "staff",
    action: "org.claim_started",
    entityType: "org_claim",
    entityId: claim.id,
    payload: { orgId, kind: "new_org" },
  });

  return {
    ok: true,
    data: {
      message: `Account created. Log in to prove you can act for ${domain}.`,
      redirectTo: `/login?verified=1&next=/org/claim/${claim.id}`,
    },
  };
}
