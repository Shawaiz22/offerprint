import { beforeEach, describe, expect, it, vi } from "vitest";
import { makeForm } from "@/tests/helpers/session-fixtures";

const mockRateLimit = vi.fn();
const mockSignIn = vi.fn();
const mockSignOut = vi.fn();
const mockForget = vi.fn();
const mockReset = vi.fn();

vi.mock("next/headers", () => ({ headers: async () => new Headers({ cookie: "c" }) }));
vi.mock("next/navigation", () => ({
  redirect: (url: string) => {
    throw new Error(`REDIRECT:${url}`);
  },
}));
vi.mock("@/server/rate-limit", () => ({ checkRateLimit: (...a: unknown[]) => mockRateLimit(...a) }));
vi.mock("@/server/auth/better-auth", () => ({
  getAuth: () => ({
    api: {
      signInEmail: (...a: unknown[]) => mockSignIn(...a),
      signOut: (...a: unknown[]) => mockSignOut(...a),
      forgetPasswordEmailOTP: (...a: unknown[]) => mockForget(...a),
      resetPasswordEmailOTP: (...a: unknown[]) => mockReset(...a),
    },
  }),
}));

import { loginAction, logoutAction, requestPasswordResetAction, resetPasswordAction } from "./session";

async function redirectTarget(run: () => Promise<unknown>): Promise<string | null> {
  try {
    await run();
  } catch (error) {
    return error instanceof Error ? error.message : null;
  }
  return null;
}

beforeEach(() => {
  mockRateLimit.mockReset().mockResolvedValue({ allowed: true });
  mockSignIn.mockReset().mockResolvedValue({});
  mockSignOut.mockReset().mockResolvedValue({});
  mockForget.mockReset().mockResolvedValue({});
  mockReset.mockReset().mockResolvedValue({});
});

describe("loginAction", () => {
  const entries = { email: " Tara@Nimbus.example ", password: "secret123" };

  it.each([
    ["bad email", { email: "nope" }, "email", "Enter a valid email."],
    ["empty password", { password: "" }, "password", "Enter your password."],
  ])("rejects %s", async (_n, patch, field, message) => {
    const res = await loginAction(null, makeForm({ ...entries, ...patch }));
    expect(res).toEqual({ ok: false, error: { code: "VALIDATION_ERROR", message, field } });
    expect(mockSignIn).not.toHaveBeenCalled();
  });

  it("is rate limited per lowercase email", async () => {
    mockRateLimit.mockResolvedValue({ allowed: false });
    const res = await loginAction(null, makeForm(entries));
    expect(res).toMatchObject({ error: { code: "RATE_LIMITED" } });
    expect(mockRateLimit).toHaveBeenCalledWith("login", "tara@nimbus.example");
    expect(mockSignIn).not.toHaveBeenCalled();
  });

  it("gives one generic message for any sign-in failure", async () => {
    mockSignIn.mockRejectedValue(new Error("USER_NOT_FOUND"));
    expect(await loginAction(null, makeForm(entries))).toEqual({
      ok: false,
      error: { code: "INVALID_CREDENTIALS", message: "Email or password did not match." },
    });
  });

  it("signs in and redirects to the dashboard by default", async () => {
    expect(await redirectTarget(() => loginAction(null, makeForm(entries)))).toBe("REDIRECT:/dashboard");
    expect(mockSignIn).toHaveBeenCalledWith(
      expect.objectContaining({ body: { email: "tara@nimbus.example", password: "secret123" } }),
    );
  });

  it("honours a same-site next path and ignores external ones", async () => {
    expect(await redirectTarget(() => loginAction(null, makeForm({ ...entries, next: "/org/claim/1" })))).toBe(
      "REDIRECT:/org/claim/1",
    );
    expect(await redirectTarget(() => loginAction(null, makeForm({ ...entries, next: "//evil.example" })))).toBe(
      "REDIRECT:/dashboard",
    );
  });
});

describe("logoutAction", () => {
  it("signs out and returns to the landing page", async () => {
    expect(await redirectTarget(() => logoutAction())).toBe("REDIRECT:/");
    expect(mockSignOut).toHaveBeenCalledTimes(1);
  });
});

describe("requestPasswordResetAction", () => {
  it("rejects an invalid email", async () => {
    expect(await requestPasswordResetAction(null, makeForm({ email: "x" }))).toEqual({
      ok: false,
      error: { code: "VALIDATION_ERROR", message: "Enter a valid email address.", field: "email" },
    });
    expect(mockForget).not.toHaveBeenCalled();
  });

  it("is rate limited", async () => {
    mockRateLimit.mockResolvedValue({ allowed: false });
    expect(await requestPasswordResetAction(null, makeForm({ email: "a@b.com" }))).toMatchObject({
      error: { code: "RATE_LIMITED" },
    });
    expect(mockRateLimit).toHaveBeenCalledWith("otpSend", "reset:a@b.com");
  });

  it("answers the same way whether or not the account exists", async () => {
    const ok = await requestPasswordResetAction(null, makeForm({ email: "A@b.com" }));
    mockForget.mockRejectedValue(new Error("no such user"));
    const missing = await requestPasswordResetAction(null, makeForm({ email: "A@b.com" }));
    expect(ok).toEqual(missing);
    expect(ok).toEqual({
      ok: true,
      data: { email: "a@b.com", message: "If an account exists for this email, we sent a 6-digit reset code." },
    });
    expect(mockForget).toHaveBeenCalledWith(expect.objectContaining({ body: { email: "a@b.com" } }));
  });
});

describe("resetPasswordAction", () => {
  const entries = { email: "a@b.com", otp: "123456", password: "new password" };

  it.each([
    ["bad code", { otp: "12" }, "otp", "Enter the 6-digit code."],
    ["short password", { password: "short" }, "password", "Password must be at least 8 characters."],
  ])("rejects %s", async (_n, patch, field, message) => {
    expect(await resetPasswordAction(null, makeForm({ ...entries, ...patch }))).toEqual({
      ok: false,
      error: { code: "VALIDATION_ERROR", message, field },
    });
    expect(mockReset).not.toHaveBeenCalled();
  });

  it("is rate limited per email", async () => {
    mockRateLimit.mockResolvedValue({ allowed: false });
    expect(await resetPasswordAction(null, makeForm(entries))).toMatchObject({ error: { code: "RATE_LIMITED" } });
    expect(mockRateLimit).toHaveBeenCalledWith("otpVerify", "reset:a@b.com");
  });

  it("reports an invalid or expired code without detail", async () => {
    mockReset.mockRejectedValue(new Error("INVALID_OTP"));
    expect(await resetPasswordAction(null, makeForm(entries))).toEqual({
      ok: false,
      error: { code: "RESET_FAILED", message: "The code was invalid or expired. Request a new code." },
    });
  });

  it("resets the password", async () => {
    expect(await resetPasswordAction(null, makeForm(entries))).toEqual({
      ok: true,
      data: { message: "Password updated. You can now log in." },
    });
    expect(mockReset).toHaveBeenCalledWith(
      expect.objectContaining({ body: { email: "a@b.com", otp: "123456", password: "new password" } }),
    );
  });
});
