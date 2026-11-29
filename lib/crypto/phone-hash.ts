import { createHmac } from "node:crypto";

/** Normalizes a phone number and returns its HMAC-SHA256 hex digest using the server pepper. */
export function hashPhone(phone: string, pepper: string): string {
  if (!pepper) {
    throw new Error("PHONE_HASH_PEPPER is required");
  }
  const normalized = phone.trim().replace(/[\s\-().]/g, "");
  return createHmac("sha256", pepper).update(normalized, "utf8").digest("hex");
}
