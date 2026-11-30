import { beforeEach, describe, expect, it, vi } from "vitest";
import { sha256Hex } from "@/lib/auth/otp";
import { chainArg, entriesOf } from "@/tests/helpers/db-history";
import { createFakeDb } from "@/tests/helpers/fake-db";
import { makeForm, makeSession } from "@/tests/helpers/session-fixtures";

const mockGetSessionContext = vi.fn();
const mockRateLimit = vi.fn();
const mockSendOtp = vi.fn();
const mockAudit = vi.fn();
const mockRevalidate = vi.fn();
let fake = createFakeDb();

vi.mock("next/cache", () => ({ revalidatePath: (p: string) => mockRevalidate(p) }));
vi.mock("@/server/auth/guards", () => ({ getSessionContext: () => mockGetSessionContext() }));
vi.mock("@/server/db", () => ({ getDb: () => fake.db }));
vi.mock("@/server/rate-limit", () => ({ checkRateLimit: (...a: unknown[]) => mockRateLimit(...a) }));
vi.mock("@/server/email/mailer", () => ({ sendOtpEmail: (...a: unknown[]) => mockSendOtp(...a) }));
vi.mock("@/server/audit/append-audit-entry", () => ({
  appendAuditEntry: (...a: unknown[]) => mockAudit(...a),
}));

import { removeExtraEmailAction, sendExtraEmailOtpAction, verifyExtraEmailOtpAction } from "./extra-email";

const candidate = makeSession({ user: { id: "cand-1", kind: "candidate", email: "riya@gmail.com" } });

function otpRow(attempts = 0, expiresIn = 60_000) {
  return {
    id: "v1",
    value: JSON.stringify({ otpHash: sha256Hex("123456"), attempts, lastSentAt: 0, userId: "cand-1", email: "x" }),
    expiresAt: new Date(Date.now() + expiresIn),
  };
}

beforeEach(() => {
  fake = createFakeDb();
  mockGetSessionContext.mockReset().mockResolvedValue(candidate);
  mockRateLimit.mockReset().mockResolvedValue({ allowed: true });
  mockSendOtp.mockReset().mockResolvedValue(undefined);
  mockAudit.mockReset();
  mockRevalidate.mockReset();
});

describe("only candidates may manage extra emails", () => {
  const cases = [
    ["send", () => sendExtraEmailOtpAction(null, makeForm({ email: "a@b.com" }))],
    ["verify", () => verifyExtraEmailOtpAction(null, makeForm({ email: "a@b.com", otp: "123456" }))],
    ["remove", () => removeExtraEmailAction(makeForm({ emailId: "e1" }))],
  ] as const;

  it.each(cases)("%s denies signed-out users and staff", async (_n, run) => {
    for (const ctx of [null, makeSession()]) {
      mockGetSessionContext.mockResolvedValue(ctx);
      expect(await run()).toMatchObject({ ok: false, error: { code: "FORBIDDEN" } });
    }
    expect(fake.history).toHaveLength(0);
    expect(mockRateLimit).not.toHaveBeenCalled();
  });
});

describe("sendExtraEmailOtpAction", () => {
  const send = (email = "Riya.Work@Nimbus.example") => sendExtraEmailOtpAction(null, makeForm({ email }));

  it("rejects an invalid address", async () => {
    expect(await send("nope")).toEqual({
      ok: false,
      error: { code: "VALIDATION_ERROR", message: "Enter a valid email.", field: "email" },
    });
  });

  it("rejects disposable addresses before spending a rate-limit slot", async () => {
    expect(await send("x@mailinator.com")).toMatchObject({ error: { code: "INVALID_EMAIL", field: "email" } });
    expect(mockRateLimit).not.toHaveBeenCalled();
  });

  it("is rate limited per user", async () => {
    mockRateLimit.mockResolvedValue({ allowed: false });
    expect(await send()).toMatchObject({ error: { code: "RATE_LIMITED" } });
    expect(mockRateLimit).toHaveBeenCalledWith("otpSend", "extra:cand-1");
    expect(fake.history).toHaveLength(0);
  });

  it("refuses an address that is already linked to an account", async () => {
    fake.queue([{ id: "e9" }]);
    expect(await send()).toMatchObject({ error: { code: "EMAIL_TAKEN", field: "email" } });
    expect(mockSendOtp).not.toHaveBeenCalled();
  });

  it("enforces the resend cooldown", async () => {
    fake.queue([], [{ id: "v1", value: JSON.stringify({ lastSentAt: Date.now() - 1_000 }), expiresAt: new Date(Date.now() + 60_000) }]);
    expect(await send()).toEqual({
      ok: false,
      error: { code: "OTP_COOLDOWN", message: "Wait 60 seconds before resending." },
    });
    expect(mockSendOtp).not.toHaveBeenCalled();
  });

  it("stores a hashed code for a new address and emails it", async () => {
    fake.queue([], []);
    const res = await send();
    expect(res).toEqual({
      ok: true,
      data: { email: "riya.work@nimbus.example", message: "We sent a 6-digit code to this email." },
    });
    const values = chainArg(entriesOf(fake, "insert")[0], "values") as { identifier: string; value: string };
    expect(values.identifier).toBe(`extra-email:cand-1:${sha256Hex("riya.work@nimbus.example")}`);
    const otp = mockSendOtp.mock.calls[0]?.[0].otp;
    expect(JSON.parse(values.value)).toMatchObject({ otpHash: sha256Hex(otp), attempts: 0, userId: "cand-1" });
    expect(values.value).not.toContain(otp);
    expect(mockSendOtp).toHaveBeenCalledWith({ to: "riya.work@nimbus.example", otp, purpose: "extra_email" });
  });

  it("replaces an older pending code instead of inserting a second row", async () => {
    fake.queue([], [{ id: "v1", value: JSON.stringify({ lastSentAt: 0 }), expiresAt: new Date(Date.now() + 60_000) }]);
    expect((await send()).ok).toBe(true);
    expect(entriesOf(fake, "insert")).toHaveLength(0);
    expect(chainArg(entriesOf(fake, "update")[0], "set")).toMatchObject({ value: expect.any(String) });
  });
});

describe("verifyExtraEmailOtpAction", () => {
  const verify = (otp = "123456") =>
    verifyExtraEmailOtpAction(null, makeForm({ email: "Riya.Work@Nimbus.example", otp }));

  it("rejects a malformed code", async () => {
    expect(await verify("1")).toEqual({
      ok: false,
      error: { code: "VALIDATION_ERROR", message: "Enter the 6-digit code.", field: "otp" },
    });
  });

  it("is rate limited per user", async () => {
    mockRateLimit.mockResolvedValue({ allowed: false });
    expect(await verify()).toMatchObject({ error: { code: "RATE_LIMITED" } });
    expect(mockRateLimit).toHaveBeenCalledWith("otpVerify", "extra:cand-1");
    expect(fake.history).toHaveLength(0);
  });

  it("returns the OTP failure and links nothing", async () => {
    fake.queue([otpRow(0)]);
    expect(await verify("000000")).toMatchObject({ error: { code: "INVALID_OTP" } });
    expect(entriesOf(fake, "insert")).toHaveLength(0);
    expect(mockAudit).not.toHaveBeenCalled();
  });

  it("links a personal email, claims earlier offers, audits and revalidates", async () => {
    // otp row, delete, institution lookup
    fake.queue([otpRow()], [], []);
    const res = await verify();
    expect(res).toEqual({
      ok: true,
      data: { message: "Email verified and linked to your account.", collegeNotice: undefined },
    });
    expect(chainArg(entriesOf(fake, "insert")[0], "values")).toMatchObject({
      userId: "cand-1",
      email: "riya.work@nimbus.example",
      kind: "personal",
    });
    expect(chainArg(entriesOf(fake, "update")[0], "set")).toEqual({ candidateUserId: "cand-1" });
    expect(mockAudit).toHaveBeenCalledWith(
      expect.objectContaining({ action: "candidate.email_added", payload: { kind: "personal" } }),
    );
    expect(mockRevalidate).toHaveBeenCalledWith("/settings");
  });

  it("flags a verified institution's domain as a college email with a notice", async () => {
    fake.queue([otpRow()], [], [{ id: "org-9", type: "institution" }]);
    const res = await verify();
    expect(res).toMatchObject({
      ok: true,
      data: { collegeNotice: expect.stringContaining("not your salary") },
    });
    expect(chainArg(entriesOf(fake, "insert")[0], "values")).toMatchObject({ kind: "college" });
  });

  it("flags edu-style domains as college emails even without an organization", async () => {
    fake.queue([otpRow()], [], []);
    await verifyExtraEmailOtpAction(null, makeForm({ email: "riya@iitb.ac.in", otp: "123456" }));
    expect(chainArg(entriesOf(fake, "insert")[0], "values")).toMatchObject({ kind: "college" });
  });
});

describe("removeExtraEmailAction", () => {
  it("requires an email id", async () => {
    expect(await removeExtraEmailAction(makeForm({}))).toEqual({
      ok: false,
      error: { code: "VALIDATION_ERROR", message: "Missing email ID." },
    });
  });

  it("returns NOT_FOUND for emails that are not the caller's", async () => {
    fake.queue([]);
    expect(await removeExtraEmailAction(makeForm({ emailId: "e1" }))).toMatchObject({
      error: { code: "NOT_FOUND" },
    });
    expect(entriesOf(fake, "delete")).toHaveLength(0);
  });

  it("never removes the primary login email", async () => {
    fake.queue([{ id: "e1", email: "riya@gmail.com" }]);
    expect(await removeExtraEmailAction(makeForm({ emailId: "e1" }))).toMatchObject({
      error: { code: "PRIMARY_EMAIL" },
    });
    expect(entriesOf(fake, "delete")).toHaveLength(0);
  });

  it("removes an extra email and revalidates settings", async () => {
    fake.queue([{ id: "e1", email: "other@x.com" }]);
    expect(await removeExtraEmailAction(makeForm({ emailId: "e1" }))).toEqual({ ok: true, data: null });
    expect(entriesOf(fake, "delete")).toHaveLength(1);
    expect(mockRevalidate).toHaveBeenCalledWith("/settings");
  });
});
