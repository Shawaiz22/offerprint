import { beforeEach, describe, expect, it, vi } from "vitest";
import { createFakeDb } from "@/tests/helpers/fake-db";
import { countOps, payloadsOf } from "@/tests/helpers/db-payloads";
import { makeStaffSession } from "@/tests/helpers/session-context";
import { companyOfferStatusAction } from "./offers-company";

let fake = createFakeDb();
const mocks = vi.hoisted(() => ({
  requirePermission: vi.fn(),
  appendAuditEntry: vi.fn(),
  sendEmail: vi.fn(),
  revalidatePath: vi.fn(),
}));

vi.mock("@/server/db", () => ({ getDb: () => fake.db }));
vi.mock("@/server/auth/guards", () => ({ requirePermission: mocks.requirePermission }));
vi.mock("@/server/audit/append-audit-entry", () => ({ appendAuditEntry: mocks.appendAuditEntry }));
vi.mock("@/server/email/mailer", () => ({ sendEmail: mocks.sendEmail }));
vi.mock("next/cache", () => ({ revalidatePath: mocks.revalidatePath }));

function form(fields: Record<string, string>): FormData {
  const data = new FormData();
  for (const [k, v] of Object.entries(fields)) data.set(k, v);
  return data;
}

const row = {
  id: "offer-1",
  code: "OP-2026-000001",
  offerStatus: "Accepted",
  statusReason: null,
  candidateUserId: "cand-1",
  candidateEmail: "asha@gmail.test",
};

describe("companyOfferStatusAction", () => {
  beforeEach(() => {
    fake = createFakeDb();
    vi.clearAllMocks();
    mocks.requirePermission.mockResolvedValue({ ok: true, data: makeStaffSession() });
    mocks.sendEmail.mockResolvedValue(undefined);
  });

  it("denies callers without issue_offers", async () => {
    const denied = { ok: false, error: { code: "FORBIDDEN", message: "no" } };
    mocks.requirePermission.mockResolvedValueOnce(denied);
    expect(await companyOfferStatusAction(form({ offerId: "o", targetStatus: "Withdrawn", reason: "Budget cut" }))).toBe(denied);
  });

  it("only allows Withdrawn or Joined", async () => {
    for (const targetStatus of ["Accepted", "Declined", "Offered", ""]) {
      expect(await companyOfferStatusAction(form({ offerId: "o", targetStatus }))).toMatchObject({
        ok: false,
        error: { code: "VALIDATION_ERROR" },
      });
    }
    expect(fake.history).toHaveLength(0);
  });

  it("cannot change an offer issued by another org", async () => {
    fake.queue([]);
    expect(await companyOfferStatusAction(form({ offerId: "other-org-offer", targetStatus: "Withdrawn", reason: "Budget cut" }))).toMatchObject({
      ok: false,
      error: { code: "NOT_FOUND" },
    });
    expect(countOps(fake, "update")).toBe(0);
  });

  it("requires a reason to withdraw and blocks Joined before Accepted", async () => {
    fake.queue([row]);
    expect(await companyOfferStatusAction(form({ offerId: "offer-1", targetStatus: "Withdrawn", reason: "x" }))).toMatchObject({
      ok: false,
      error: { code: "STATUS_BLOCKED" },
    });
    fake.queue([{ ...row, offerStatus: "Offered" }]);
    expect(await companyOfferStatusAction(form({ offerId: "offer-1", targetStatus: "Joined" }))).toMatchObject({
      ok: false,
      error: { code: "STATUS_BLOCKED", message: "Only an Accepted offer can be marked Joined." },
    });
    expect(countOps(fake, "update")).toBe(0);
  });

  it("withdraws an Accepted offer: records the reason, notifies the candidate, emails, and alerts coordinators", async () => {
    fake.queue([row], [], [], [{ email: "asha@iitx.example" }, { email: "weird-no-domain" }], [{ id: "inst-1" }], [{ userId: "coord-1" }, { userId: "coord-2" }]);
    const res = await companyOfferStatusAction(form({ offerId: "offer-1", targetStatus: "Withdrawn", reason: "Hiring freeze" }));
    expect(res).toEqual({ ok: true, data: null });

    expect(payloadsOf(fake, "update")).toEqual([{ offerStatus: "Withdrawn", statusReason: "Hiring freeze" }]);
    const inserts = payloadsOf(fake, "insert") as Array<Record<string, unknown>>;
    expect(inserts[0]).toMatchObject({
      userId: "cand-1",
      type: "offer.withdrawn",
      title: "Nimbus Ledger withdrew offer OP-2026-000001",
      body: "Reason: Hiring freeze",
    });
    expect(inserts.slice(1).map((n) => [n.userId, n.type])).toEqual([
      ["coord-1", "coordinator.offer_withdrawn"],
      ["coord-2", "coordinator.offer_withdrawn"],
    ]);
    expect(mocks.sendEmail).toHaveBeenCalledWith(expect.objectContaining({ to: "asha@gmail.test" }));
    expect(mocks.appendAuditEntry).toHaveBeenCalledWith(
      expect.objectContaining({ action: "offer.status_changed", actorUserId: "staff-1", payload: { to: "Withdrawn" } }),
    );
    expect(mocks.revalidatePath).toHaveBeenCalledWith("/offers/offer-1");
    expect(mocks.revalidatePath).toHaveBeenCalledWith("/hr");
  });

  it("does not alert coordinators when the withdrawn offer was never Accepted or the candidate has no college email", async () => {
    fake.queue([{ ...row, offerStatus: "Offered" }]);
    await companyOfferStatusAction(form({ offerId: "offer-1", targetStatus: "Withdrawn", reason: "Hiring freeze" }));
    expect(countOps(fake, "select")).toBe(1);

    fake = createFakeDb();
    fake.queue([row], [], [], []);
    await companyOfferStatusAction(form({ offerId: "offer-1", targetStatus: "Withdrawn", reason: "Hiring freeze" }));
    expect(payloadsOf(fake, "insert")).toHaveLength(1);
  });

  it("skips email for .example addresses and survives mail failures and offers without an account", async () => {
    fake.queue([{ ...row, candidateEmail: "a@demo.example", candidateUserId: null, offerStatus: "Offered" }]);
    await companyOfferStatusAction(form({ offerId: "offer-1", targetStatus: "Withdrawn", reason: "Hiring freeze" }));
    expect(mocks.sendEmail).not.toHaveBeenCalled();
    expect(payloadsOf(fake, "insert")).toHaveLength(0);

    fake = createFakeDb();
    fake.queue([{ ...row, offerStatus: "Offered", candidateUserId: null }]);
    mocks.sendEmail.mockRejectedValueOnce(new Error("smtp down"));
    expect((await companyOfferStatusAction(form({ offerId: "offer-1", targetStatus: "Withdrawn", reason: "Hiring freeze" }))).ok).toBe(true);
  });

  it("marks an Accepted offer Joined, keeping the old status reason and asking the candidate to confirm", async () => {
    fake.queue([{ ...row, statusReason: "earlier note" }]);
    expect(await companyOfferStatusAction(form({ offerId: "offer-1", targetStatus: "Joined" }))).toEqual({ ok: true, data: null });
    expect(payloadsOf(fake, "update")).toEqual([{ offerStatus: "Joined", statusReason: "earlier note" }]);
    expect(payloadsOf(fake, "insert")[0]).toMatchObject({
      type: "offer.joined",
      title: "Nimbus Ledger marked offer OP-2026-000001 as Joined",
    });
    expect(mocks.sendEmail).not.toHaveBeenCalled();
  });
});
