import "server-only";
import { sha256Hex } from "@/lib/auth/otp";
import type { SignupFlow } from "@/lib/auth/signup-email-rules";

export type OrgTypeInput = "company" | "agency" | "institution";

export interface PendingSignupPayload {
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

/** Keys the verification row that holds a signup waiting for its OTP, derived from the email hash. */
export function pendingIdentifier(email: string): string {
  return `pending-signup:${sha256Hex(email.trim().toLowerCase())}`;
}
