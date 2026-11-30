import { z } from "zod";

/** Email plus the 6-digit code from an OTP email; shared by signup and extra-email verification. */
export const verifyOtpSchema = z
  .object({
    email: z.string().trim().email().max(254),
    otp: z
      .string()
      .trim()
      .regex(/^\d{6}$/, "Enter the 6-digit code."),
  })
  .strict();

/** A single email field, used wherever only an address is submitted. */
export const emailOnlySchema = z
  .object({
    email: z.string().trim().email("Enter a valid email.").max(254),
  })
  .strict();

/** Returns the requested post-login path only when it is a same-site path, otherwise the dashboard. */
export function safeNextPath(nextPath?: string): string {
  if (!nextPath || !nextPath.startsWith("/") || nextPath.startsWith("//")) {
    return "/dashboard";
  }
  return nextPath;
}
