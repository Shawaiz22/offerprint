import { describe, expect, it } from "vitest";
import { emailOnlySchema, safeNextPath, verifyOtpSchema } from "./schemas";

describe("verifyOtpSchema", () => {
  it("accepts a trimmed email and six digits", () => {
    expect(verifyOtpSchema.parse({ email: " a@b.com ", otp: " 123456 " })).toEqual({
      email: "a@b.com",
      otp: "123456",
    });
  });

  it.each(["12345", "1234567", "12345a", ""])("rejects the code %j", (otp) => {
    const res = verifyOtpSchema.safeParse({ email: "a@b.com", otp });
    expect(res.success).toBe(false);
    if (!res.success) expect(res.error.issues[0]?.message).toBe("Enter the 6-digit code.");
  });

  it("rejects unknown keys and bad emails", () => {
    expect(verifyOtpSchema.safeParse({ email: "a@b.com", otp: "123456", x: 1 }).success).toBe(false);
    expect(verifyOtpSchema.safeParse({ email: "nope", otp: "123456" }).success).toBe(false);
  });
});

describe("emailOnlySchema", () => {
  it("accepts an email and rejects invalid, long or extra input", () => {
    expect(emailOnlySchema.safeParse({ email: "a@b.com" }).success).toBe(true);
    expect(emailOnlySchema.safeParse({ email: "nope" }).success).toBe(false);
    expect(emailOnlySchema.safeParse({ email: `${"a".repeat(250)}@b.com` }).success).toBe(false);
    expect(emailOnlySchema.safeParse({ email: "a@b.com", extra: 1 }).success).toBe(false);
  });
});

describe("safeNextPath", () => {
  it("keeps same-site paths", () => {
    expect(safeNextPath("/org/claim/1")).toBe("/org/claim/1");
  });

  it.each([undefined, "", "https://evil.example", "//evil.example", "evil"])(
    "falls back to the dashboard for %j",
    (value) => {
      expect(safeNextPath(value)).toBe("/dashboard");
    },
  );
});
