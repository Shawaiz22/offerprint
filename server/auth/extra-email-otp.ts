import "server-only";
import { eq } from "drizzle-orm";
import { OTP_MAX_ATTEMPTS } from "@/lib/constants";
import { otpMatches, sha256Hex } from "@/lib/auth/otp";
import type { ActionResult } from "@/server/auth/guards";
import type { AppDb } from "@/server/db";
import { verification } from "@/server/db/schema";

export interface ExtraEmailPending {
  otpHash: string;
  attempts: number;
  lastSentAt: number;
  userId: string;
  email: string;
}

/** Keys the verification row for an extra-email OTP by user and hashed address. */
export function extraEmailIdentifier(userId: string, email: string): string {
  return `extra-email:${userId}:${sha256Hex(email)}`;
}

/** Checks the submitted code against the stored extra-email OTP, counting wrong tries and consuming the row on success or lockout. */
export async function consumeExtraEmailOtp(
  db: AppDb,
  identifier: string,
  otp: string,
): Promise<ActionResult<null>> {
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
  if (!otpMatches(otp, pending.otpHash)) {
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
    return { ok: false, error: { code: "INVALID_OTP", message: "Incorrect code. Try again." } };
  }

  await db.delete(verification).where(eq(verification.id, row.id));
  return { ok: true, data: null };
}
