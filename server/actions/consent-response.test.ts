import { beforeEach, describe, expect, it, vi } from "vitest";
import { CONSENT_MAX_DAYS } from "@/lib/constants";
import { createFakeDb } from "@/tests/helpers/fake-db";
import { countOps, payloadsOf } from "@/tests/helpers/db-payloads";
import { makeSessionContext } from "@/tests/helpers/session-context";
import { respondConsentRequestAction, revokeConsentAction } from "./consent-response";

let fake = createFakeDb();
const mocks = vi.hoisted(() => ({
  getSessionContext: vi.fn(),
  appendAuditEntry: vi.fn(),
  revalidatePath: vi.fn(),
}));

vi.mock("@/server/db", () => ({ getDb: () => fake.db }));
vi.mock("@/server/auth/guards", () => ({ getSessionContext: mocks.getSessionContext }));
vi.mock("@/server/audit/append-audit-entry", () => ({ appendAuditEntry: mocks.appendAuditEntry }));
vi.mock("next/cache", () => ({ revalidatePath: mocks.revalidatePath }));

function form(fields: Record<string, string | string[]>): FormData {
  const data = new FormData();
  for (const [k, v] of Object.entries(fields)) {
    for (const item of Array.isArray(v) ? v : [v]) data.append(k, item);
  }
  return data;
}

const pending = { id: "req-1", candidateUserId: "user-1", candidateEmail: "asha@inbox.example", status: "pending" };

describe("respondConsentRequestAction", () => {
  beforeEach(() => {
    fake = createFakeDb();
    vi.clearAllMocks();
    mocks.getSessionContext.mockResolvedValue(makeSessionContext());
  });

  it("denies visitors and non-candidates", async () => {
    mocks.getSessionContext.mockResolvedValueOnce(null);
    expect(await respondConsentRequestAction(form({ requestId: "req-1", decision: "approved" }))).toMatchObject({
      ok: false,
      error: { code: "FORBIDDEN" },
    });
    mocks.getSessionContext.mockResolvedValueOnce(makeSessionContext({ user: { kind: "staff" } }));
    expect(await respondConsentRequestAction(form({ requestId: "req-1", decision: "approved" }))).toMatchObject({
      ok: false,
      error: { code: "FORBIDDEN" },
    });
  });

  it("validates the decision", async () => {
    expect(await respondConsentRequestAction(form({ requestId: "", decision: "approved" }))).toMatchObject({
      ok: false,
      error: { code: "VALIDATION_ERROR" },
    });
    expect(await respondConsentRequestAction(form({ requestId: "req-1", decision: "maybe" }))).toMatchObject({
      ok: false,
      error: { code: "VALIDATION_ERROR" },
    });
    expect(fake.history).toHaveLength(0);
  });

  it("cannot answer requests addressed to someone else or no longer pending", async () => {
    fake.queue([{ email: "asha@inbox.example" }], [{ ...pending, candidateUserId: "other", candidateEmail: "other@x.com" }]);
    expect(await respondConsentRequestAction(form({ requestId: "req-1", decision: "approved" }))).toMatchObject({
      ok: false,
      error: { code: "NOT_FOUND" },
    });
    fake.queue([], [{ ...pending, status: "approved" }]);
    expect(await respondConsentRequestAction(form({ requestId: "req-1", decision: "approved" }))).toMatchObject({
      ok: false,
      error: { code: "NOT_FOUND" },
    });
    fake.queue([], []);
    expect(await respondConsentRequestAction(form({ requestId: "missing", decision: "declined" }))).toMatchObject({
      ok: false,
      error: { code: "NOT_FOUND" },
    });
    expect(countOps(fake, "update")).toBe(0);
  });

  it("accepts a request addressed to one of the caller's verified emails even before it is linked to the account", async () => {
    fake.queue([{ email: "asha@inbox.example" }], [{ ...pending, candidateUserId: null }]);
    expect(await respondConsentRequestAction(form({ requestId: "req-1", decision: "declined" }))).toEqual({
      ok: true,
      data: null,
    });
    expect(payloadsOf(fake, "update")[0]).toMatchObject({ status: "declined", candidateUserId: "user-1" });
  });

  it("declines and audits", async () => {
    fake.queue([], [pending]);
    expect(await respondConsentRequestAction(form({ requestId: "req-1", decision: "declined" }))).toEqual({ ok: true, data: null });
    expect(mocks.appendAuditEntry).toHaveBeenCalledWith(expect.objectContaining({ action: "consent.declined", entityId: "req-1" }));
    expect(mocks.revalidatePath).toHaveBeenCalledWith("/candidate");
    expect(countOps(fake, "insert")).toBe(0);
  });

  it("requires at least one offer and one field to approve", async () => {
    fake.queue([], [pending]);
    expect(await respondConsentRequestAction(form({ requestId: "req-1", decision: "approved", fields: ["role"] }))).toMatchObject({
      ok: false,
      error: { code: "VALIDATION_ERROR" },
    });
    fake.queue([], [pending]);
    expect(await respondConsentRequestAction(form({ requestId: "req-1", decision: "approved", offerIds: ["o1"], fields: ["bogus"] }))).toMatchObject({
      ok: false,
      error: { code: "VALIDATION_ERROR" },
    });
  });

  it("grants nothing for offers the caller does not own", async () => {
    fake.queue([], [pending], []);
    expect(
      await respondConsentRequestAction(form({ requestId: "req-1", decision: "approved", offerIds: ["not-mine"], fields: ["role"] })),
    ).toMatchObject({ ok: false, error: { code: "NOT_FOUND" } });
    expect(fake.db.transaction).not.toHaveBeenCalled();
  });

  it("approves with one grant per owned offer, clamping the expiry, and audits", async () => {
    fake.queue([], [pending], [{ id: "o1" }, { id: "o2" }]);
    const res = await respondConsentRequestAction(
      form({ requestId: "req-1", decision: "approved", offerIds: ["o1", "o2", "o-not-mine"], fields: ["role", "annual_ctc"], days: "999" }),
    );
    expect(res).toEqual({ ok: true, data: null });

    const updates = payloadsOf(fake, "update") as Array<Record<string, unknown>>;
    expect(updates[0]).toMatchObject({ status: "approved", candidateUserId: "user-1" });
    const maxExpiry = Date.now() + CONSENT_MAX_DAYS * 86_400_000;
    expect(Math.abs((updates[0].expiresAt as Date).getTime() - maxExpiry)).toBeLessThan(5000);

    const grants = payloadsOf(fake, "insert") as Array<Record<string, unknown>>;
    expect(grants.map((g) => g.offerId)).toEqual(["o1", "o2"]);
    expect(grants[0]).toMatchObject({ consentRequestId: "req-1", fields: ["role", "annual_ctc"] });
    expect(mocks.appendAuditEntry).toHaveBeenCalledWith(
      expect.objectContaining({ action: "consent.granted", payload: { offerCount: 2, fields: ["role", "annual_ctc"], days: CONSENT_MAX_DAYS } }),
      fake.db,
    );
    expect(mocks.revalidatePath).toHaveBeenCalledWith("/hr/checks");
  });
});

describe("revokeConsentAction", () => {
  beforeEach(() => {
    fake = createFakeDb();
    vi.clearAllMocks();
    mocks.getSessionContext.mockResolvedValue(makeSessionContext());
  });

  it("denies non-candidates", async () => {
    mocks.getSessionContext.mockResolvedValueOnce(null);
    expect(await revokeConsentAction(form({ requestId: "req-1" }))).toMatchObject({ ok: false, error: { code: "FORBIDDEN" } });
  });

  it("can only revoke the caller's own request", async () => {
    fake.queue([]);
    expect(await revokeConsentAction(form({ requestId: "someone-elses" }))).toMatchObject({ ok: false, error: { code: "NOT_FOUND" } });
    expect(fake.db.transaction).not.toHaveBeenCalled();
  });

  it("revokes the request and every grant, and audits", async () => {
    fake.queue([pending]);
    expect(await revokeConsentAction(form({ requestId: "req-1" }))).toEqual({ ok: true, data: null });
    const updates = payloadsOf(fake, "update") as Array<Record<string, unknown>>;
    expect(updates[0]).toEqual({ status: "revoked" });
    expect(updates[1].revokedAt).toBeInstanceOf(Date);
    expect(mocks.appendAuditEntry).toHaveBeenCalledWith(expect.objectContaining({ action: "consent.revoked" }), fake.db);
    expect(mocks.revalidatePath).toHaveBeenCalledWith("/hr/checks");
  });
});
