import { beforeEach, describe, expect, it, vi } from "vitest";
import { sha256Hex } from "@/lib/auth/otp";
import { chainArg, entriesOf } from "@/tests/helpers/db-history";
import { createFakeDb } from "@/tests/helpers/fake-db";

const mockHeaders = vi.fn();
const mockRateLimit = vi.fn();
const mockCheckMx = vi.fn();
const mockSendOtp = vi.fn();
let fake = createFakeDb();

vi.mock("next/headers", () => ({ headers: () => mockHeaders() }));
vi.mock("@/server/db", () => ({ getDb: () => fake.db }));
vi.mock("@/server/rate-limit", () => ({ checkRateLimit: (...a: unknown[]) => mockRateLimit(...a) }));
vi.mock("@/server/domains/check-mx", () => ({ checkMx: (...a: unknown[]) => mockCheckMx(...a) }));
vi.mock("@/server/email/mailer", () => ({ sendOtpEmail: (...a: unknown[]) => mockSendOtp(...a) }));

import { startPendingSignup, type StartSignupInput } from "./pending-signup";

const staffInput: StartSignupInput = {
  flow: "staff",
  name: "  Tara Rao ",
  email: " Tara@Nimbus.example ",
  password: "correct horse",
  phone: " +91 99999 99999 ",
  designation: " HR lead ",
};

function sentOtp(): string {
  return mockSendOtp.mock.calls[0]?.[0].otp;
}

beforeEach(() => {
  fake = createFakeDb();
  mockHeaders.mockReset().mockResolvedValue(new Headers({ "x-forwarded-for": "1.2.3.4, 5.6.7.8" }));
  mockRateLimit.mockReset().mockResolvedValue({ allowed: true });
  mockCheckMx.mockReset().mockResolvedValue(true);
  mockSendOtp.mockReset().mockResolvedValue(undefined);
});

describe("startPendingSignup", () => {
  it("rate limits by client IP and by email, and stops before any database work", async () => {
    mockRateLimit.mockImplementation(async (bucket: string) => ({ allowed: bucket !== "otpSend" }));
    const res = await startPendingSignup(staffInput);
    expect(res).toMatchObject({ ok: false, error: { code: "RATE_LIMITED" } });
    expect(mockRateLimit).toHaveBeenCalledWith("signup", "1.2.3.4");
    expect(mockRateLimit).toHaveBeenCalledWith("otpSend", "tara@nimbus.example");
    expect(fake.history).toHaveLength(0);
    expect(mockSendOtp).not.toHaveBeenCalled();
  });

  it("blocks when the IP bucket is exhausted", async () => {
    mockRateLimit.mockImplementation(async (bucket: string) => ({ allowed: bucket !== "signup" }));
    expect(await startPendingSignup(staffInput)).toMatchObject({ error: { code: "RATE_LIMITED" } });
  });

  it("falls back to x-real-ip, then to 'unknown', for the client IP", async () => {
    mockHeaders.mockResolvedValue(new Headers({ "x-real-ip": "9.9.9.9" }));
    await startPendingSignup(staffInput);
    expect(mockRateLimit).toHaveBeenCalledWith("signup", "9.9.9.9");
    mockHeaders.mockResolvedValue(new Headers());
    await startPendingSignup(staffInput);
    expect(mockRateLimit).toHaveBeenCalledWith("signup", "unknown");
    mockHeaders.mockResolvedValue(new Headers({ "x-forwarded-for": " " }));
    await startPendingSignup(staffInput);
    expect(mockRateLimit).toHaveBeenLastCalledWith("otpSend", "tara@nimbus.example");
  });

  it("rejects free email for staff before looking up DNS or storing anything", async () => {
    const res = await startPendingSignup({ ...staffInput, email: "tara@gmail.com" });
    expect(res).toMatchObject({ ok: false, error: { code: "FREE_EMAIL_NOT_ALLOWED", field: "email" } });
    expect(mockCheckMx).not.toHaveBeenCalled();
    expect(fake.history).toHaveLength(0);
  });

  it("rejects domains with no MX records", async () => {
    mockCheckMx.mockResolvedValue(false);
    const res = await startPendingSignup(staffInput);
    expect(res).toEqual({
      ok: false,
      error: {
        code: "NO_MX_RECORD",
        message: "This domain cannot receive email (no MX records found).",
        field: "email",
      },
    });
    expect(mockCheckMx).toHaveBeenCalledWith("nimbus.example");
    expect(mockSendOtp).not.toHaveBeenCalled();
  });

  it("lets candidates sign up without an MX check and passes along the college warning", async () => {
    const res = await startPendingSignup({
      flow: "candidate",
      name: "Riya",
      email: "riya@iitb.ac.in",
      password: "correct horse",
      phone: "9999999999",
    });
    expect(res).toMatchObject({ ok: true, data: { collegeWarning: expect.stringContaining("personal email") } });
    expect(mockCheckMx).not.toHaveBeenCalled();
  });

  it("stores a hashed OTP and trimmed details, then emails the code", async () => {
    fake.queue([]);
    const res = await startPendingSignup({ ...staffInput, orgType: "company", orgDisplayName: " Nimbus " });
    expect(res).toEqual({
      ok: true,
      data: { message: "We sent a 6-digit verification code to your email.", collegeWarning: undefined },
    });

    const values = chainArg(entriesOf(fake, "insert")[0], "values") as {
      id: string;
      identifier: string;
      value: string;
      expiresAt: Date;
    };
    expect(values.id).toMatch(/^[0-9a-f]{32}$/);
    expect(values.identifier).toBe(`pending-signup:${sha256Hex("tara@nimbus.example")}`);
    expect(values.expiresAt.getTime()).toBeGreaterThan(Date.now());

    const stored = JSON.parse(values.value);
    const otp = sentOtp();
    expect(otp).toMatch(/^\d{6}$/);
    expect(stored).toMatchObject({
      otpHash: sha256Hex(otp),
      attempts: 0,
      flow: "staff",
      name: "Tara Rao",
      email: "tara@nimbus.example",
      phone: "+91 99999 99999",
      designation: "HR lead",
      orgType: "company",
      orgDisplayName: "Nimbus",
    });
    expect(values.value).not.toContain(otp);
    expect(mockSendOtp).toHaveBeenCalledWith({ to: "tara@nimbus.example", otp, purpose: "signup" });
  });

  it("stores nulls for omitted optional fields", async () => {
    fake.queue([]);
    await startPendingSignup({ ...staffInput, designation: undefined });
    const values = chainArg(entriesOf(fake, "insert")[0], "values") as { value: string };
    expect(JSON.parse(values.value)).toMatchObject({ designation: null, orgType: null, orgDisplayName: null });
  });

  it("enforces the resend cooldown on a live pending signup", async () => {
    fake.queue([
      {
        id: "v1",
        value: JSON.stringify({ lastSentAt: Date.now() - 5_000 }),
        expiresAt: new Date(Date.now() + 60_000),
      },
    ]);
    const res = await startPendingSignup(staffInput);
    expect(res).toEqual({
      ok: false,
      error: { code: "OTP_COOLDOWN", message: "Wait 60 seconds before requesting another code." },
    });
    expect(mockSendOtp).not.toHaveBeenCalled();
    expect(entriesOf(fake, "update")).toHaveLength(0);
  });

  it.each([
    ["an old send", { lastSentAt: Date.now() - 120_000 }, 60_000],
    ["an expired row", { lastSentAt: Date.now() }, -1_000],
  ])("replaces the existing row after %s", async (_n, payload, expiresIn) => {
    fake.queue([{ id: "v1", value: JSON.stringify(payload), expiresAt: new Date(Date.now() + expiresIn) }]);
    const res = await startPendingSignup(staffInput);
    expect(res.ok).toBe(true);
    expect(entriesOf(fake, "insert")).toHaveLength(0);
    const set = chainArg(entriesOf(fake, "update")[0], "set") as { value: string; expiresAt: Date };
    expect(JSON.parse(set.value).otpHash).toBe(sha256Hex(sentOtp()));
    expect(set.expiresAt.getTime()).toBeGreaterThan(Date.now());
  });

  it("overwrites a malformed pending row instead of failing", async () => {
    fake.queue([{ id: "v1", value: "{broken", expiresAt: new Date(Date.now() + 60_000) }]);
    expect((await startPendingSignup(staffInput)).ok).toBe(true);
    expect(entriesOf(fake, "update")).toHaveLength(1);
  });
});
