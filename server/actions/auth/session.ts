"use server";

import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { z } from "zod";
import { emailOnlySchema, safeNextPath, verifyOtpSchema } from "@/lib/auth/schemas";
import { firstIssueFailure } from "@/lib/validation/first-issue-error";
import { getAuth } from "@/server/auth/better-auth";
import type { ActionResult } from "@/server/auth/guards";
import { checkRateLimit } from "@/server/rate-limit";

const loginSchema = z
  .object({
    email: z.string().trim().email("Enter a valid email.").max(254),
    password: z.string().min(1, "Enter your password.").max(128),
    next: z.string().max(200).optional(),
  })
  .strict();

const resetConfirmSchema = verifyOtpSchema
  .extend({ password: z.string().min(8, "Password must be at least 8 characters.").max(128) })
  .strict();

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
    return firstIssueFailure(parsed.error, "Enter your email and password.");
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
    await getAuth().api.signInEmail({
      body: { email, password: parsed.data.password },
      headers: await headers(),
    });
  } catch {
    return {
      ok: false,
      error: { code: "INVALID_CREDENTIALS", message: "Email or password did not match." },
    };
  }

  redirect(safeNextPath(parsed.data.next));
}

/** Logs out the current user and returns to the landing page. */
export async function logoutAction(): Promise<void> {
  await getAuth().api.signOut({ headers: await headers() });
  redirect("/");
}

/** Sends a password-reset OTP email without revealing whether the account exists. */
export async function requestPasswordResetAction(
  _prev: ActionResult<{ email: string; message: string }> | null,
  formData: FormData,
): Promise<ActionResult<{ email: string; message: string }>> {
  const parsed = emailOnlySchema.safeParse({ email: formData.get("email") });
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
    await getAuth().api.forgetPasswordEmailOTP({ body: { email }, headers: await headers() });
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
    return firstIssueFailure(parsed.error, "Check your code and new password.");
  }

  const email = parsed.data.email.toLowerCase();
  const rl = await checkRateLimit("otpVerify", `reset:${email}`);
  if (!rl.allowed) {
    return {
      ok: false,
      error: { code: "RATE_LIMITED", message: "Too many attempts. Request a new code." },
    };
  }

  try {
    await getAuth().api.resetPasswordEmailOTP({
      body: { email, otp: parsed.data.otp, password: parsed.data.password },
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

  return { ok: true, data: { message: "Password updated. You can now log in." } };
}
