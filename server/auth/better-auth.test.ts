import { beforeEach, describe, expect, it, vi } from "vitest";

const mockBetterAuth = vi.fn((config: unknown) => ({ config }));
const mockEmailOtp = vi.fn((opts: unknown) => ({ id: "email-otp", opts }));
const mockSendOtpEmail = vi.fn();

vi.mock("better-auth", () => ({ betterAuth: (c: unknown) => mockBetterAuth(c) }));
vi.mock("better-auth/adapters/drizzle", () => ({
  drizzleAdapter: (db: unknown, opts: unknown) => ({ adapter: true, db, opts }),
}));
vi.mock("better-auth/next-js", () => ({ nextCookies: () => ({ id: "next-cookies" }) }));
vi.mock("better-auth/plugins", () => ({ emailOTP: (o: unknown) => mockEmailOtp(o) }));
vi.mock("@/lib/env", () => ({
  getEnv: () => ({ BETTER_AUTH_SECRET: "s".repeat(32), BETTER_AUTH_URL: "http://localhost:3000" }),
}));
vi.mock("@/server/db", () => ({ getDb: () => ({ fake: true }), schema: { s: 1 } }));
vi.mock("@/server/email/mailer", () => ({ sendOtpEmail: (p: unknown) => mockSendOtpEmail(p) }));

describe("getAuth", () => {
  beforeEach(() => {
    vi.resetModules();
    mockBetterAuth.mockClear();
    mockEmailOtp.mockClear();
    mockSendOtpEmail.mockReset();
  });

  it("builds one instance and reuses it", async () => {
    const { getAuth } = await import("./better-auth");
    expect(getAuth()).toBe(getAuth());
    expect(mockBetterAuth).toHaveBeenCalledTimes(1);
    const config = mockBetterAuth.mock.calls[0]?.[0] as Record<string, unknown>;
    expect(config.baseURL).toBe("http://localhost:3000");
    expect(config.emailAndPassword).toMatchObject({ enabled: true, requireEmailVerification: true });
  });

  it("maps OTP types to email purposes", async () => {
    const { getAuth } = await import("./better-auth");
    getAuth();
    const opts = mockEmailOtp.mock.calls[0]?.[0] as {
      sendVerificationOTP: (a: { email: string; otp: string; type: string }) => Promise<void>;
    };
    await opts.sendVerificationOTP({ email: "a@b.com", otp: "111111", type: "forget-password" });
    await opts.sendVerificationOTP({ email: "a@b.com", otp: "222222", type: "email-verification" });
    expect(mockSendOtpEmail).toHaveBeenNthCalledWith(1, {
      to: "a@b.com",
      otp: "111111",
      purpose: "password_reset",
    });
    expect(mockSendOtpEmail).toHaveBeenNthCalledWith(2, {
      to: "a@b.com",
      otp: "222222",
      purpose: "signup",
    });
  });
});
