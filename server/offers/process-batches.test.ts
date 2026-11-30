import { beforeEach, describe, expect, it, vi } from "vitest";
import { createFakeDb } from "@/tests/helpers/fake-db";
import { payloadsOf } from "@/tests/helpers/db-payloads";
import { processDueBatches } from "./process-batches";

let fake = createFakeDb();
const mocks = vi.hoisted(() => ({
  appendAuditEntry: vi.fn(),
  sendEmail: vi.fn(),
}));

vi.mock("@/server/db", () => ({ getDb: () => fake.db }));
vi.mock("@/server/audit/append-audit-entry", () => ({ appendAuditEntry: mocks.appendAuditEntry }));
vi.mock("@/server/email/mailer", () => ({ sendEmail: mocks.sendEmail }));
vi.mock("@/lib/env", () => ({ getEnv: () => ({ APP_URL: "https://offerprint.test/" }) }));

const batch = { id: "b1", orgId: "org-1" };

function offerRow(overrides: Record<string, unknown>) {
  return {
    id: "o1",
    candidateEmail: "asha@gmail.test",
    candidateUserId: null,
    issuerNameAtIssue: "Nimbus Ledger",
    ...overrides,
  };
}

describe("processDueBatches", () => {
  beforeEach(() => {
    fake = createFakeDb();
    vi.clearAllMocks();
    mocks.sendEmail.mockResolvedValue(undefined);
  });

  it("does nothing when no batch is due", async () => {
    fake.queue([]);
    expect(await processDueBatches()).toEqual({ processedBatches: 0, sentOffers: 0 });
    expect(mocks.sendEmail).not.toHaveBeenCalled();
    expect(fake.db.transaction).not.toHaveBeenCalled();
  });

  it("links an existing account by email, notifies in app, emails a login link and audits", async () => {
    fake.queue(
      [batch],
      [offerRow({})],
      [{ email: "asha@gmail.test", userId: "u-asha" }],
      [{ id: "b1" }],
    );
    const res = await processDueBatches();

    expect(res).toEqual({ processedBatches: 1, sentOffers: 1 });
    const updates = payloadsOf(fake, "update") as Array<Record<string, unknown>>;
    expect(updates[0]).toMatchObject({ status: "sent" });
    expect(updates[1]).toMatchObject({ candidateUserId: "u-asha" });
    expect(payloadsOf(fake, "insert")[0]).toMatchObject({
      userId: "u-asha",
      type: "offer.issued",
      href: "/offers/o1",
    });
    expect(mocks.appendAuditEntry).toHaveBeenCalledWith(
      expect.objectContaining({ action: "offer_batch.sent", entityId: "b1", payload: { orgId: "org-1", count: 1 } }),
      fake.db,
    );
    expect(mocks.sendEmail).toHaveBeenCalledWith(
      expect.objectContaining({
        to: "asha@gmail.test",
        text: expect.stringContaining("https://offerprint.test/login"),
      }),
    );
  });

  it("invites candidates without an account to sign up instead of logging in", async () => {
    fake.queue([batch], [offerRow({})], [], [{ id: "b1" }]);
    await processDueBatches();
    expect(payloadsOf(fake, "insert")).toHaveLength(0);
    expect(mocks.sendEmail.mock.calls[0][0].text).toContain("https://offerprint.test/signup");
  });

  it("keeps an already-linked candidate user and skips .example and missing emails", async () => {
    fake.queue(
      [batch],
      [
        offerRow({ id: "o1", candidateUserId: "u-1", candidateEmail: "kept@demo.example" }),
        offerRow({ id: "o2", candidateEmail: null }),
      ],
      [{ email: "other@x.test", userId: "u-x" }],
      [{ id: "b1" }],
    );
    const res = await processDueBatches();
    expect(res.sentOffers).toBe(2);
    const updates = payloadsOf(fake, "update") as Array<Record<string, unknown>>;
    expect(updates[1]).toMatchObject({ candidateUserId: "u-1" });
    expect(updates[2]).toMatchObject({ candidateUserId: null });
    expect(mocks.sendEmail).not.toHaveBeenCalled();
  });

  it("does not send anything when another worker already claimed the batch", async () => {
    fake.queue([batch], [offerRow({})], [], []);
    await processDueBatches();
    expect(payloadsOf(fake, "insert")).toHaveLength(0);
    expect(mocks.appendAuditEntry).not.toHaveBeenCalled();
  });

  it("skips the account lookup for a batch with no unsent offers and swallows mail failures", async () => {
    fake.queue([batch, { id: "b2", orgId: "org-2" }], [], [{ id: "b1" }], [offerRow({ id: "o3" })], [], [{ id: "b2" }]);
    mocks.sendEmail.mockRejectedValue(new Error("smtp down"));
    const res = await processDueBatches();
    expect(res).toEqual({ processedBatches: 2, sentOffers: 1 });
    expect(mocks.sendEmail).toHaveBeenCalledTimes(1);
  });
});
