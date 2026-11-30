import { createHash, randomInt, timingSafeEqual } from "node:crypto";

/** Returns the SHA-256 hex digest of a string, used to store OTPs and key verification rows without raw values. */
export function sha256Hex(value: string): string {
  return createHash("sha256").update(value, "utf8").digest("hex");
}

/** Generates a uniformly random 6-digit code. */
export function generateOtp(): string {
  return randomInt(100_000, 1_000_000).toString();
}

/** Compares a submitted code with the stored SHA-256 hash in constant time. */
export function otpMatches(submittedOtp: string, expectedHashHex: string): boolean {
  const submitted = Buffer.from(sha256Hex(submittedOtp), "hex");
  const expected = Buffer.from(expectedHashHex, "hex");
  return submitted.length === expected.length && timingSafeEqual(submitted, expected);
}

/** Tells whether a stored pending payload was sent less than the cooldown ago; unreadable payloads never block a resend. */
export function isWithinResendCooldown(
  storedJson: string,
  nowMs: number,
  cooldownSeconds: number,
): boolean {
  try {
    const parsed: unknown = JSON.parse(storedJson);
    if (typeof parsed !== "object" || parsed === null || !("lastSentAt" in parsed)) {
      return false;
    }
    const { lastSentAt } = parsed;
    return typeof lastSentAt === "number" && nowMs - lastSentAt < cooldownSeconds * 1000;
  } catch {
    return false;
  }
}
