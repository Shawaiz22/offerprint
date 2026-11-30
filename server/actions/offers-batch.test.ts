import { beforeEach, describe, expect, it, vi } from "vitest";
import { createFakeDb } from "@/tests/helpers/fake-db";
import { countOps, payloadsOf } from "@/tests/helpers/db-payloads";
import { makeStaffSession } from "@/tests/helpers/session-context";
import { sendBatchNowAction, undoBatchAction } from "./offers-batch";

let fake = createFakeDb();
const mocks = vi.hoisted(() => ({
  requirePermission: vi.fn(),
  appendAuditEntry: vi.fn(),
  processDueBatches: vi.fn(),
  revalidatePath: vi.fn(),
}));

vi.mock("@/server/db", () => ({ getDb: () => fake.db }));
vi.mock("@/server/auth/guards", () => ({ requirePermission: mocks.requirePermission }));
vi.mock("@/server/audit/append-audit-entry", () => ({ appendAuditEntry: mocks.appendAuditEntry }));
vi.mock("@/server/offers/process-batches", () => ({ processDueBatches: mocks.processDueBatches }));
vi.mock("next/cache", () => ({ revalidatePath: mocks.revalidatePath }));

function form(batchId: string): FormData {
  const data = new FormData();
  data.set("batchId", batchId);
  return data;
}

describe("undoBatchAction", () => {
  beforeEach(() => {
    fake = createFakeDb();
    vi.clearAllMocks();
    mocks.requirePermission.mockResolvedValue({ ok: true, data: makeStaffSession() });
  });

  it("denies callers without issue_offers", async () => {
    const denied = { ok: false, error: { code: "FORBIDDEN", message: "no" } };
    mocks.requirePermission.mockResolvedValueOnce(denied);
    expect(await undoBatchAction(form("b1"))).toBe(denied);
    expect(fake.history).toHaveLength(0);
  });

  it("cannot undo a batch of another org, a sent batch, or an unknown batch", async () => {
    fake.queue([]);
    expect(await undoBatchAction(form("b-other-org"))).toMatchObject({ ok: false, error: { code: "CANNOT_UNDO" } });
    fake.queue([{ id: "b1", status: "sent" }]);
    expect(await undoBatchAction(form("b1"))).toMatchObject({ ok: false, error: { code: "CANNOT_UNDO" } });
    expect(fake.db.transaction).not.toHaveBeenCalled();
  });

  it("marks the batch undone, soft-deletes its offers and audits in one transaction", async () => {
    fake.queue([{ id: "b1", status: "scheduled" }]);
    expect(await undoBatchAction(form("b1"))).toEqual({ ok: true, data: null });

    expect(fake.db.transaction).toHaveBeenCalledTimes(1);
    const updates = payloadsOf(fake, "update") as Array<Record<string, unknown>>;
    expect(updates[0]).toEqual({ status: "undone" });
    expect(updates[1].deletedAt).toBeInstanceOf(Date);
    expect(mocks.appendAuditEntry).toHaveBeenCalledWith(
      expect.objectContaining({ action: "offer_batch.undone", entityId: "b1", actorRole: "admin", payload: { orgId: "org-1" } }),
      fake.db,
    );
    expect(mocks.revalidatePath).toHaveBeenCalledWith("/hr/batches/b1");
    expect(mocks.revalidatePath).toHaveBeenCalledWith("/hr");
  });
});

describe("sendBatchNowAction", () => {
  beforeEach(() => {
    fake = createFakeDb();
    vi.clearAllMocks();
    mocks.requirePermission.mockResolvedValue({ ok: true, data: makeStaffSession() });
    mocks.processDueBatches.mockResolvedValue({ processedBatches: 1, sentOffers: 1 });
  });

  it("denies callers without issue_offers", async () => {
    const denied = { ok: false, error: { code: "FORBIDDEN", message: "no" } };
    mocks.requirePermission.mockResolvedValueOnce(denied);
    expect(await sendBatchNowAction(form("b1"))).toBe(denied);
    expect(mocks.processDueBatches).not.toHaveBeenCalled();
  });

  it("brings the send time forward for scheduled batches of the caller's org and processes due batches", async () => {
    expect(await sendBatchNowAction(form("b1"))).toEqual({ ok: true, data: null });
    const [update] = payloadsOf(fake, "update") as Array<{ sendAfter: Date }>;
    expect(Math.abs(update.sendAfter.getTime() - Date.now())).toBeLessThan(2000);
    expect(countOps(fake, "update")).toBe(1);
    expect(mocks.processDueBatches).toHaveBeenCalledTimes(1);
    expect(mocks.revalidatePath).toHaveBeenCalledWith("/hr/batches/b1");
  });
});
