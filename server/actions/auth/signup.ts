"use server";

import { z } from "zod";
import { verifyOtpSchema } from "@/lib/auth/schemas";
import { firstIssueFailure } from "@/lib/validation/first-issue-error";
import type { ActionResult } from "@/server/auth/guards";
import { completePendingSignup, type CompleteSignupResult } from "@/server/auth/complete-signup";
import { startPendingSignup } from "@/server/auth/pending-signup";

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

type StartSignupResult = ActionResult<{ message: string; email: string; collegeWarning?: string }>;

/** Starts Form A (candidate/staff) or Form B (organization) signup by sending an OTP. */
export async function startSignupAction(
  _prev: StartSignupResult | null,
  formData: FormData,
): Promise<StartSignupResult> {
  const parsed = startSignupSchema.safeParse({
    flow: formData.get("flow"),
    name: formData.get("name"),
    email: formData.get("email"),
    password: formData.get("password"),
    phone: formData.get("phone"),
    designation: formData.get("designation") || undefined,
    orgType: formData.get("orgType") || undefined,
    orgDisplayName: formData.get("orgDisplayName") || undefined,
  });
  if (!parsed.success) {
    return firstIssueFailure(parsed.error, "Check the form fields.");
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
