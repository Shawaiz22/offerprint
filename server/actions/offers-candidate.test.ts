import { beforeEach, describe, expect, it, vi } from "vitest";
import { createFakeDb } from "@/tests/helpers/fake-db";
import { countOps, payloadsOf } from "@/tests/helpers/db-payloads";
import { makeSessionContext } from "@/tests/helpers/session-context";
import { candidateOfferFlagAction, candidateOfferStatusAction } from "./offers-candidate";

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

function form(fields: Record<string, string>): FormData {
  const data = new FormData();
  for (const [k, v] of Object.entries(fields)) data.set(k, v);
  return data;
}

const offered = {
  id: "offer-1",
  code: "OP-2026-000001",
  orgId: "org-1",
  offerStatus: "Offered",
  verificationStatus: "Verified",
  expiresOn: null,
};

describe("candidateOfferStatusAction", () => {
  beforeEach(() => {
    fake = createFakeDb();
    vi.clearAllMocks();
    mocks.getSessionContext.mockResolvedValue(makeSessionContext());
  });

  it("denies visitors and staff", async () => {
    mocks.getSessionContext.mockResolvedValueOnce(null);
    expect(await candidateOfferStatusAction(form({ offerId: "o", actionType: "Accepted" }))).toMatchObject({
      ok: false,
      error: { code: "FORBIDDEN" },
    });
    mocks.getSessionContext.mockResolvedValueOnce(makeSessionContext({ user: { kind: "staff" } }));
    expect(await candidateOfferStatusAction(form({ offerId: "o", actionType: "Accepted" }))).toMatchObject({
      ok: false,
      error: { code: "FORBIDDEN" },
    });
    expect(fake.history).toHaveLength(0);
  });

  it("cannot touch an offer that is not the caller's", async () => {
    fake.queue([]);
    expect(await candidateOfferStatusAction(form({ offerId: "someone-elses", actionType: "Accepted" }))).toMatchObject({
      ok: false,
      error: { code: "NOT_FOUND" },
    });
    expect(countOps(fake, "update")).toBe(0);
  });

  it("accepts an Offered, Verified offer and audits it", async () => {
    fake.queue([offered]);
    expect(await candidateOfferStatusAction(form({ offerId: "offer-1", actionType: "Accepted" }))).toEqual({
      ok: true,
      data: null,
    });
    expect(payloadsOf(fake, "update")).toEqual([{ offerStatus: "Accepted" }]);
    expect(mocks.appendAuditEntry).toHaveBeenCalledWith(
      expect.objectContaining({ action: "offer.status_changed", actorRole: "candidate", payload: { to: "Accepted" } }),
    );
    expect(mocks.revalidatePath).toHaveBeenCalledWith("/offers/offer-1");
    expect(mocks.revalidatePath).toHaveBeenCalledWith("/candidate");
  });

  it("blocks changes the status rules forbid (already decided, expired)", async () => {
    fake.queue([{ ...offered, offerStatus: "Declined" }]);
    expect(await candidateOfferStatusAction(form({ offerId: "offer-1", actionType: "Accepted" }))).toMatchObject({
      ok: false,
      error: { code: "STATUS_BLOCKED", message: "Offer is already Declined and cannot be changed." },
    });
    fake.queue([{ ...offered, verificationStatus: "Expired" }]);
    expect(await candidateOfferStatusAction(form({ offerId: "offer-1", actionType: "Declined" }))).toMatchObject({
      ok: false,
      error: { code: "STATUS_BLOCKED" },
    });
    expect(countOps(fake, "update")).toBe(0);
  });

  it("rejects unknown action types, including statuses only the company may set", async () => {
    for (const actionType of ["Withdrawn", "Joined", "accepted", ""]) {
      fake.queue([offered]);
      expect(await candidateOfferStatusAction(form({ offerId: "offer-1", actionType }))).toMatchObject({
        ok: false,
        error: { code: "VALIDATION_ERROR" },
      });
    }
    expect(countOps(fake, "update")).toBe(0);
  });

  it("confirms Joined only when the company already marked it Joined", async () => {
    fake.queue([{ ...offered, offerStatus: "Accepted" }]);
    expect(await candidateOfferStatusAction(form({ offerId: "offer-1", actionType: "confirm_joined" }))).toMatchObject({
      ok: false,
      error: { code: "INVALID_STATE" },
    });

    fake.queue([{ ...offered, offerStatus: "Joined" }]);
    expect(await candidateOfferStatusAction(form({ offerId: "offer-1", actionType: "confirm_joined" }))).toEqual({
      ok: true,
      data: null,
    });
    const [update] = payloadsOf(fake, "update") as Array<{ joinedConfirmedAt: Date }>;
    expect(update.joinedConfirmedAt).toBeInstanceOf(Date);
    expect(mocks.appendAuditEntry).toHaveBeenCalledWith(expect.objectContaining({ action: "offer.joined_confirmed" }));
  });
});

describe("candidateOfferFlagAction", () => {
  beforeEach(() => {
    fake = createFakeDb();
    vi.clearAllMocks();
    mocks.getSessionContext.mockResolvedValue(makeSessionContext());
  });

  it("denies non-candidates and rejects unknown flags", async () => {
    mocks.getSessionContext.mockResolvedValueOnce(null);
    expect(await candidateOfferFlagAction(form({ offerId: "o", flag: "not_me" }))).toMatchObject({
      ok: false,
      error: { code: "FORBIDDEN" },
    });
    expect(await candidateOfferFlagAction(form({ offerId: "o", flag: "spam" }))).toMatchObject({
      ok: false,
      error: { code: "VALIDATION_ERROR" },
    });
    expect(fake.history).toHaveLength(0);
  });

  it("cannot flag an offer that is not the caller's", async () => {
    fake.queue([]);
    expect(await candidateOfferFlagAction(form({ offerId: "x", flag: "not_me" }))).toMatchObject({
      ok: false,
      error: { code: "NOT_FOUND" },
    });
    expect(countOps(fake, "insert")).toBe(0);
  });

  it("records the flag, opens a dispute with the candidate's note, and notifies every active org member", async () => {
    fake.queue([offered], [], [], [{ userId: "m1" }, { userId: "m2" }]);
    expect(await candidateOfferFlagAction(form({ offerId: "offer-1", flag: "details_wrong", note: "  CTC is lower  " }))).toEqual({
      ok: true,
      data: null,
    });
    expect(payloadsOf(fake, "update")).toEqual([{ candidateFlag: "details_wrong" }]);
    const inserts = payloadsOf(fake, "insert") as Array<Record<string, unknown>>;
    expect(inserts[0]).toMatchObject({
      offerId: "offer-1",
      raisedByUserId: "user-1",
      kind: "details_wrong",
      text: "CTC is lower",
      status: "open",
    });
    expect(inserts.slice(1).map((n) => n.userId)).toEqual(["m1", "m2"]);
    expect(inserts[1]).toMatchObject({
      type: "offer.dispute",
      title: "Candidate flagged offer OP-2026-000001",
      body: "Candidate reported: Details look wrong.",
    });
    expect(mocks.appendAuditEntry).toHaveBeenCalledWith(
      expect.objectContaining({ action: "offer.flagged", payload: { flag: "details_wrong" } }),
    );
    expect(mocks.revalidatePath).toHaveBeenCalledWith("/offers/offer-1");
  });

  it("uses default wording without a note and skips org notifications for offers without an org", async () => {
    fake.queue([{ ...offered, orgId: null }]);
    await candidateOfferFlagAction(form({ offerId: "offer-1", flag: "not_me" }));
    const inserts = payloadsOf(fake, "insert") as Array<Record<string, unknown>>;
    expect(inserts).toHaveLength(1);
    expect(inserts[0].text).toBe("Candidate reported: Not me.");
  });

  it("truncates very long notes to 500 characters", async () => {
    fake.queue([{ ...offered, orgId: null }]);
    await candidateOfferFlagAction(form({ offerId: "offer-1", flag: "not_me", note: "n".repeat(900) }));
    expect(((payloadsOf(fake, "insert") as Array<Record<string, unknown>>)[0].text as string).length).toBe(500);
  });
});
