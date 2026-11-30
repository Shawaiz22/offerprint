import { beforeEach, describe, expect, it, vi } from "vitest";
import { sha256Hex } from "@/lib/auth/otp";
import { hashPhone } from "@/lib/crypto/phone-hash";
import { chainArg, entriesOf } from "@/tests/helpers/db-history";
import { createFakeDb } from "@/tests/helpers/fake-db";
import type { PendingSignupPayload } from "./pending-record";

const mockRateLimit = vi.fn();
const mockSignUp = vi.fn();
const mockAudit = vi.fn();
let fake = createFakeDb();

vi.mock("next/headers", () => ({ headers: async () => new Headers() }));
vi.mock("@/lib/env", () => ({ getEnv: () => ({ PHONE_HASH_PEPPER: "pepper" }) }));
vi.mock("@/server/db", () => ({ getDb: () => fake.db }));
vi.mock("@/server/rate-limit", () => ({ checkRateLimit: (...a: unknown[]) => mockRateLimit(...a) }));
vi.mock("@/server/auth/better-auth", () => ({
  getAuth: () => ({ api: { signUpEmail: (...a: unknown[]) => mockSignUp(...a) } }),
}));
vi.mock("@/server/audit/append-audit-entry", () => ({
  appendAuditEntry: (...a: unknown[]) => mockAudit(...a),
}));

import { completePendingSignup } from "./complete-signup";

function pendingRow(over: Partial<PendingSignupPayload> = {}, expiresIn = 60_000) {
  const payload: PendingSignupPayload = {
    otpHash: sha256Hex("123456"),
    attempts: 0,
    lastSentAt: Date.now(),
    flow: "staff",
    name: "Tara Rao",
    email: "tara@nimbus.example",
    password: "correct horse",
    phone: "+91 99999 99999",
    designation: "HR lead",
    orgType: null,
    orgDisplayName: null,
    ...over,
  };
  return { id: "v1", value: JSON.stringify(payload), expiresAt: new Date(Date.now() + expiresIn) };
}

beforeEach(() => {
  fake = createFakeDb();
  mockRateLimit.mockReset().mockResolvedValue({ allowed: true });
  mockSignUp.mockReset().mockResolvedValue({ user: { id: "u-new" } });
  mockAudit.mockReset();
});

describe("completePendingSignup: OTP checks", () => {
  it("is rate limited per email", async () => {
    mockRateLimit.mockResolvedValue({ allowed: false });
    const res = await completePendingSignup(" Tara@Nimbus.example ", "123456");
    expect(res).toMatchObject({ ok: false, error: { code: "RATE_LIMITED" } });
    expect(mockRateLimit).toHaveBeenCalledWith("otpVerify", "tara@nimbus.example");
    expect(fake.history).toHaveLength(0);
  });

  it("reports a missing pending signup as expired without deleting anything", async () => {
    fake.queue([]);
    expect(await completePendingSignup("tara@nimbus.example", "123456")).toMatchObject({
      error: { code: "OTP_EXPIRED" },
    });
    expect(entriesOf(fake, "delete")).toHaveLength(0);
  });

  it("deletes an expired pending signup and reports it expired", async () => {
    fake.queue([pendingRow({}, -1)]);
    expect(await completePendingSignup("tara@nimbus.example", "123456")).toMatchObject({
      error: { code: "OTP_EXPIRED" },
    });
    expect(entriesOf(fake, "delete")).toHaveLength(1);
    expect(mockSignUp).not.toHaveBeenCalled();
  });

  it("locks out a signup that already used all attempts", async () => {
    fake.queue([pendingRow({ attempts: 5 })]);
    expect(await completePendingSignup("tara@nimbus.example", "123456")).toMatchObject({
      error: { code: "OTP_LOCKED" },
    });
    expect(entriesOf(fake, "delete")).toHaveLength(1);
  });

  it("counts a wrong code and says how many attempts remain", async () => {
    fake.queue([pendingRow({ attempts: 1 })]);
    const res = await completePendingSignup("tara@nimbus.example", "000000");
    expect(res).toEqual({
      ok: false,
      error: { code: "INVALID_OTP", message: "Incorrect code. 3 attempts left." },
    });
    const set = chainArg(entriesOf(fake, "update")[0], "set") as { value: string };
    expect(JSON.parse(set.value).attempts).toBe(2);
    expect(mockSignUp).not.toHaveBeenCalled();
  });

  it("locks the signup on the final wrong code", async () => {
    fake.queue([pendingRow({ attempts: 4 })]);
    expect(await completePendingSignup("tara@nimbus.example", "000000")).toMatchObject({
      error: { code: "OTP_LOCKED" },
    });
    expect(entriesOf(fake, "delete")).toHaveLength(1);
    expect(entriesOf(fake, "update")).toHaveLength(0);
  });

  it("refuses when an account with the email already exists, after consuming the code", async () => {
    fake.queue([pendingRow()], [], [{ id: "u-old" }]);
    expect(await completePendingSignup("tara@nimbus.example", "123456")).toEqual({
      ok: false,
      error: { code: "ACCOUNT_EXISTS", message: "An account with this email exists. Log in." },
    });
    expect(entriesOf(fake, "delete")).toHaveLength(1);
    expect(mockSignUp).not.toHaveBeenCalled();
  });

  it("reports a failed account creation", async () => {
    fake.queue([pendingRow()], [], []);
    mockSignUp.mockResolvedValue({});
    expect(await completePendingSignup("tara@nimbus.example", "123456")).toMatchObject({
      error: { code: "SIGNUP_FAILED" },
    });
    expect(entriesOf(fake, "insert")).toHaveLength(0);
  });
});

describe("completePendingSignup: account creation", () => {
  it("creates a verified candidate, links earlier offers and sends them to log in", async () => {
    fake.queue([pendingRow({ flow: "candidate", email: "riya@gmail.com", designation: null })]);
    const res = await completePendingSignup("riya@gmail.com", " 123456 ");
    expect(res).toEqual({
      ok: true,
      data: { message: "Account created. Log in to view your offers.", redirectTo: "/login?verified=1" },
    });
    expect(mockSignUp).toHaveBeenCalledWith(
      expect.objectContaining({
        body: expect.objectContaining({
          kind: "candidate",
          email: "riya@gmail.com",
          phoneHash: hashPhone("+91 99999 99999", "pepper"),
          designation: undefined,
          isDemo: false,
        }),
      }),
    );
    const updates = entriesOf(fake, "update");
    expect(chainArg(updates[0], "set")).toEqual({ emailVerified: true });
    expect(chainArg(updates[1], "set")).toEqual({ candidateUserId: "u-new" });
    expect(chainArg(entriesOf(fake, "insert")[0], "values")).toMatchObject({
      userId: "u-new",
      email: "riya@gmail.com",
      kind: "personal",
    });
    expect(mockAudit).toHaveBeenCalledWith(
      expect.objectContaining({ actorRole: "candidate", action: "user.registered", payload: { kind: "candidate" } }),
    );
  });

  it("marks a candidate's college address as a college email", async () => {
    fake.queue([pendingRow({ flow: "candidate", email: "riya@iitb.ac.in" })]);
    await completePendingSignup("riya@iitb.ac.in", "123456");
    expect(chainArg(entriesOf(fake, "insert")[0], "values")).toMatchObject({ kind: "college" });
  });

  it("registers staff on an unknown domain with a prompt to register the company", async () => {
    fake.queue([pendingRow()], [], [], [], [], [], [{ value: 3 }]);
    // order: row, delete, user lookup, update user, insert email, org lookup, waiting count
    const res = await completePendingSignup("tara@nimbus.example", "123456");
    expect(res).toMatchObject({
      ok: true,
      data: {
        showRegisterOrgLink: true,
        waitingVerificationCount: 3,
        redirectTo: "/login?verified=1",
        message: expect.stringContaining("Nobody from nimbus.example has registered yet"),
      },
    });
    expect(chainArg(entriesOf(fake, "insert")[0], "values")).toMatchObject({ kind: "work" });
    expect(entriesOf(fake, "insert")).toHaveLength(1);
    expect(mockAudit).toHaveBeenCalledWith(expect.objectContaining({ actorRole: "staff" }));
  });
});

describe("completePendingSignup: organization flow", () => {
  it("opens a claim for a new organization and routes login to it", async () => {
    // row, delete, user lookup, update user, insert email, org lookup, insert org, insert claim
    fake.queue([pendingRow({ flow: "org", orgType: "company", orgDisplayName: "Nimbus" })], [], [], [], [], [], [{ id: "org-1" }], [{ id: "claim-1" }]);
    const res = await completePendingSignup("tara@nimbus.example", "123456");
    expect(res).toEqual({
      ok: true,
      data: {
        message: "Account created. Log in to prove you can act for nimbus.example.",
        redirectTo: "/login?verified=1&next=/org/claim/claim-1",
      },
    });
    expect(mockSignUp).toHaveBeenCalledWith(
      expect.objectContaining({ body: expect.objectContaining({ kind: "staff" }) }),
    );
  });
});
