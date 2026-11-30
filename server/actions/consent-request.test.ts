import { beforeEach, describe, expect, it, vi } from "vitest";
import { CONSENT_DEFAULT_DAYS } from "@/lib/constants";
import { createFakeDb } from "@/tests/helpers/fake-db";
import { countOps, payloadsOf } from "@/tests/helpers/db-payloads";
import { makeStaffSession } from "@/tests/helpers/session-context";
import { requestConsentAction } from "./consent-request";

let fake = createFakeDb();
const mocks = vi.hoisted(() => ({
  requirePermission: vi.fn(),
  checkRateLimit: vi.fn(),
  appendAuditEntry: vi.fn(),
  sendEmail: vi.fn(),
  revalidatePath: vi.fn(),
}));

vi.mock("@/server/db", () => ({ getDb: () => fake.db }));
vi.mock("@/server/auth/guards", () => ({ requirePermission: mocks.requirePermission }));
vi.mock("@/server/rate-limit", () => ({ checkRateLimit: mocks.checkRateLimit }));
vi.mock("@/server/audit/append-audit-entry", () => ({ appendAuditEntry: mocks.appendAuditEntry }));
vi.mock("@/server/email/mailer", () => ({ sendEmail: mocks.sendEmail }));
vi.mock("next/cache", () => ({ revalidatePath: mocks.revalidatePath }));
vi.mock("@/lib/env", () => ({ getEnv: () => ({ APP_URL: "https://offerprint.test/" }) }));

function form(email: string, purpose: string, fields: string[]): FormData {
  const data = new FormData();
  data.set("candidateEmail", email);
  data.set("purpose", purpose);
  for (const f of fields) data.append("fields", f);
  return data;
}

describe("requestConsentAction", () => {
  beforeEach(() => {
    fake = createFakeDb();
    vi.clearAllMocks();
    mocks.requirePermission.mockResolvedValue({ ok: true, data: makeStaffSession() });
    mocks.checkRateLimit.mockResolvedValue({ allowed: true });
    mocks.sendEmail.mockResolvedValue(undefined);
  });

  it("denies callers without check_candidates", async () => {
    const denied = { ok: false, error: { code: "FORBIDDEN", message: "no" } };
    mocks.requirePermission.mockResolvedValueOnce(denied);
    expect(await requestConsentAction(null, form("a@b.com", "Background check", ["role"]))).toBe(denied);
    expect(mocks.requirePermission).toHaveBeenCalledWith("check_candidates");
  });

  it("requires an org membership", async () => {
    mocks.requirePermission.mockResolvedValueOnce({ ok: true, data: makeStaffSession({ membership: null, organization: null }) });
    expect(await requestConsentAction(null, form("a@b.com", "Background check", ["role"]))).toMatchObject({
      ok: false,
      error: { code: "NO_ORG" },
    });
  });

  it("rate limits per organization", async () => {
    mocks.checkRateLimit.mockResolvedValueOnce({ allowed: false });
    expect(await requestConsentAction(null, form("a@b.com", "Background check", ["role"]))).toMatchObject({
      ok: false,
      error: { code: "RATE_LIMITED" },
    });
    expect(mocks.checkRateLimit).toHaveBeenCalledWith("consentRequest", "org-1");
    expect(fake.history).toHaveLength(0);
  });

  it("validates email, purpose and fields, ignoring unknown field names", async () => {
    expect(await requestConsentAction(null, form("nope", "Background check", ["role"]))).toMatchObject({
      ok: false,
      error: { code: "VALIDATION_ERROR" },
    });
    expect(await requestConsentAction(null, form("a@b.com", "x", ["role"]))).toMatchObject({
      ok: false,
      error: { code: "VALIDATION_ERROR", message: "Enter a purpose." },
    });
    expect(await requestConsentAction(null, form("a@b.com", "Background check", ["ssn"]))).toMatchObject({
      ok: false,
      error: { code: "VALIDATION_ERROR", message: "Select at least one field." },
    });
    expect(fake.history).toHaveLength(0);
  });

  it("creates a pending request, notifies a known account, emails and audits", async () => {
    fake.queue([{ userId: "cand-1" }], [{ id: "req-1" }]);
    const res = await requestConsentAction(null, form("Asha@Inbox.com", "Background check", ["role", "annual_ctc"]));
    expect(res).toEqual({ ok: true, data: { message: "Request sent." } });

    const inserts = payloadsOf(fake, "insert") as Array<Record<string, unknown>>;
    expect(inserts[0]).toMatchObject({
      requesterMembershipId: "mem-1",
      requesterOrgId: "org-1",
      candidateEmail: "asha@inbox.com",
      candidateUserId: "cand-1",
      requestedFields: ["role", "annual_ctc"],
      status: "pending",
    });
    const days = ((inserts[0].expiresAt as Date).getTime() - Date.now()) / 86_400_000;
    expect(days).toBeGreaterThan(CONSENT_DEFAULT_DAYS - 0.01);
    expect(days).toBeLessThanOrEqual(CONSENT_DEFAULT_DAYS);
    expect(inserts[1]).toMatchObject({ userId: "cand-1", type: "consent.requested", body: "Purpose: Background check" });
    expect(mocks.sendEmail).toHaveBeenCalledWith(
      expect.objectContaining({ to: "asha@inbox.com", text: expect.stringContaining("https://offerprint.test/login") }),
    );
    expect(mocks.appendAuditEntry).toHaveBeenCalledWith(
      expect.objectContaining({ action: "consent.requested", entityId: "req-1", payload: { orgId: "org-1", fields: ["role", "annual_ctc"] } }),
    );
    expect(mocks.revalidatePath).toHaveBeenCalledWith("/hr/checks");
  });

  it("gives the same answer for an unknown email, so it never reveals whether an account exists", async () => {
    fake.queue([], [{ id: "req-2" }]);
    const res = await requestConsentAction(null, form("nobody@inbox.com", "Background check", ["role"]));
    expect(res).toEqual({ ok: true, data: { message: "Request sent." } });
    expect((payloadsOf(fake, "insert") as Array<Record<string, unknown>>)[0].candidateUserId).toBeNull();
    expect(payloadsOf(fake, "insert")).toHaveLength(1);
  });

  it("does not email .example addresses and ignores mail failures", async () => {
    fake.queue([], [{ id: "req-3" }]);
    await requestConsentAction(null, form("a@demo.example", "Background check", ["role"]));
    expect(mocks.sendEmail).not.toHaveBeenCalled();

    fake = createFakeDb();
    fake.queue([], [{ id: "req-4" }]);
    mocks.sendEmail.mockRejectedValueOnce(new Error("smtp"));
    expect((await requestConsentAction(null, form("a@inbox.com", "Background check", ["role"]))).ok).toBe(true);
    expect(countOps(fake, "insert")).toBe(1);
  });
});
