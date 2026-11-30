import { describe, expect, it } from "vitest";
import { classifyEmailDomain } from "@/lib/domains/classify-email-domain";
import { COLLEGE_EMAIL_WARNING, evaluateSignupEmail } from "./signup-email-rules";

describe("evaluateSignupEmail", () => {
  it("rejects invalid addresses for every flow", () => {
    for (const flow of ["candidate", "staff", "org"] as const) {
      expect(evaluateSignupEmail(flow, classifyEmailDomain("not-an-email"))).toEqual({
        ok: false,
        error: { code: "INVALID_EMAIL", message: "Enter a valid email address.", field: "email" },
      });
    }
  });

  it("lets candidates use free and disposable addresses without an MX check", () => {
    expect(evaluateSignupEmail("candidate", classifyEmailDomain("a@gmail.com"))).toEqual({
      ok: true,
      collegeWarning: undefined,
      requiresMxCheck: false,
    });
    expect(evaluateSignupEmail("candidate", classifyEmailDomain("a@mailinator.com")).ok).toBe(true);
  });

  it("warns candidates on college domains", () => {
    expect(evaluateSignupEmail("candidate", classifyEmailDomain("a@iitb.ac.in"))).toEqual({
      ok: true,
      collegeWarning: COLLEGE_EMAIL_WARNING,
      requiresMxCheck: false,
    });
  });

  it.each(["staff", "org"] as const)("blocks disposable, free and typo domains for %s", (flow) => {
    expect(evaluateSignupEmail(flow, classifyEmailDomain("a@mailinator.com"))).toMatchObject({
      error: { code: "DISPOSABLE_EMAIL", field: "email" },
    });
    expect(evaluateSignupEmail(flow, classifyEmailDomain("a@gmail.com"))).toMatchObject({
      error: { code: "FREE_EMAIL_NOT_ALLOWED" },
    });
    expect(evaluateSignupEmail(flow, classifyEmailDomain("a@gmial.com"))).toMatchObject({
      error: { code: "TYPO_DOMAIN", message: "Check your email domain. Did you mean gmail.com?" },
    });
  });

  it("requires an MX check for work domains", () => {
    expect(evaluateSignupEmail("staff", classifyEmailDomain("a@nimbus.example"))).toEqual({
      ok: true,
      requiresMxCheck: true,
    });
  });
});
