import { isCollegeDomain, type EmailDomainClassification } from "@/lib/domains/classify-email-domain";

export type SignupFlow = "candidate" | "staff" | "org";

export const COLLEGE_EMAIL_WARNING =
  "You may lose this inbox when you leave. Use a personal email to log in, and add this one later as an extra email.";

export type SignupEmailDecision =
  | { ok: false; error: { code: string; message: string; field: "email" } }
  | { ok: true; collegeWarning?: string; requiresMxCheck: boolean };

function reject(code: string, message: string): SignupEmailDecision {
  return { ok: false, error: { code, message, field: "email" } };
}

/** Decides whether an email may start signup for a flow: candidates may use any valid address, staff and org need a deliverable work domain. */
export function evaluateSignupEmail(
  flow: SignupFlow,
  classification: EmailDomainClassification,
): SignupEmailDecision {
  if (classification.kind === "invalid") {
    return reject("INVALID_EMAIL", "Enter a valid email address.");
  }
  if (flow === "candidate") {
    return {
      ok: true,
      collegeWarning: isCollegeDomain(classification.registrableDomain) ? COLLEGE_EMAIL_WARNING : undefined,
      requiresMxCheck: false,
    };
  }
  if (classification.kind === "disposable") {
    return reject(
      "DISPOSABLE_EMAIL",
      "Disposable email addresses are not allowed for staff or company accounts.",
    );
  }
  if (classification.kind === "free") {
    return reject(
      "FREE_EMAIL_NOT_ALLOWED",
      "Use your work email address. Free email providers cannot register as staff.",
    );
  }
  if (classification.kind === "typo") {
    return reject("TYPO_DOMAIN", `Check your email domain. Did you mean ${classification.suggestion}?`);
  }
  return { ok: true, requiresMxCheck: true };
}
