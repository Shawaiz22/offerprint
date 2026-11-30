import { beforeEach, describe, expect, it, vi } from "vitest";
import { makeForm } from "@/tests/helpers/session-fixtures";

const mockStart = vi.fn();
const mockComplete = vi.fn();

vi.mock("@/server/auth/pending-signup", () => ({ startPendingSignup: (...a: unknown[]) => mockStart(...a) }));
vi.mock("@/server/auth/complete-signup", () => ({
  completePendingSignup: (...a: unknown[]) => mockComplete(...a),
}));

import { startSignupAction, verifySignupOtpAction } from "./signup";

const candidate = {
  flow: "candidate",
  name: "Riya Shah",
  email: "Riya@Gmail.com",
  password: "correct horse",
  phone: "+91 99999 99999",
};

beforeEach(() => {
  mockStart.mockReset().mockResolvedValue({ ok: true, data: { message: "sent", collegeWarning: "warn" } });
  mockComplete.mockReset();
});

describe("startSignupAction", () => {
  it.each([
    ["name too short", { name: "R" }, "name", "Enter your full name."],
    ["bad email", { email: "nope" }, "email", "Enter a valid email address."],
    ["short password", { password: "short" }, "password", "Password must be at least 8 characters."],
    ["bad phone", { phone: "abc" }, "phone", "Enter a valid phone number."],
    ["unknown flow", { flow: "admin" }, "flow", undefined],
  ])("rejects %s", async (_n, patch, field, message) => {
    const res = await startSignupAction(null, makeForm({ ...candidate, ...patch }));
    expect(res).toMatchObject({ ok: false, error: { code: "VALIDATION_ERROR", field } });
    if (message) expect(res).toMatchObject({ error: { message } });
    expect(mockStart).not.toHaveBeenCalled();
  });

  it.each(["staff", "org"])("requires a designation for the %s flow", async (flow) => {
    const res = await startSignupAction(null, makeForm({ ...candidate, flow, orgType: "company" }));
    expect(res).toEqual({
      ok: false,
      error: { code: "VALIDATION_ERROR", message: "Enter your role or designation.", field: "designation" },
    });
    expect(mockStart).not.toHaveBeenCalled();
  });

  it("requires an organization type for the org flow", async () => {
    const res = await startSignupAction(null, makeForm({ ...candidate, flow: "org", designation: "Founder" }));
    expect(res).toEqual({
      ok: false,
      error: { code: "VALIDATION_ERROR", message: "Select an organization type.", field: "orgType" },
    });
  });

  it("passes parsed input on and returns the lowercase email with the warning", async () => {
    const res = await startSignupAction(null, makeForm(candidate));
    expect(res).toEqual({
      ok: true,
      data: { message: "sent", email: "riya@gmail.com", collegeWarning: "warn" },
    });
    expect(mockStart).toHaveBeenCalledWith(
      expect.objectContaining({ flow: "candidate", name: "Riya Shah", designation: undefined }),
    );
  });

  it("accepts a complete org signup", async () => {
    const res = await startSignupAction(
      null,
      makeForm({ ...candidate, flow: "org", designation: "Founder", orgType: "agency", orgDisplayName: "Nimbus" }),
    );
    expect(res.ok).toBe(true);
    expect(mockStart).toHaveBeenCalledWith(
      expect.objectContaining({ orgType: "agency", orgDisplayName: "Nimbus", designation: "Founder" }),
    );
  });

  it("returns the failure from the signup service unchanged", async () => {
    const failure = { ok: false, error: { code: "RATE_LIMITED", message: "slow down" } };
    mockStart.mockResolvedValue(failure);
    expect(await startSignupAction(null, makeForm(candidate))).toEqual(failure);
  });
});

describe("verifySignupOtpAction", () => {
  it("rejects a malformed code before the service is called", async () => {
    const res = await verifySignupOtpAction(null, makeForm({ email: "a@b.com", otp: "12" }));
    expect(res).toEqual({
      ok: false,
      error: { code: "VALIDATION_ERROR", message: "Enter the 6-digit code.", field: "otp" },
    });
    expect(mockComplete).not.toHaveBeenCalled();
  });

  it("completes signup with the trimmed email and code", async () => {
    mockComplete.mockResolvedValue({ ok: true, data: { message: "ok", redirectTo: "/login" } });
    const res = await verifySignupOtpAction(null, makeForm({ email: " a@b.com ", otp: "123456" }));
    expect(res).toEqual({ ok: true, data: { message: "ok", redirectTo: "/login" } });
    expect(mockComplete).toHaveBeenCalledWith("a@b.com", "123456");
  });
});
