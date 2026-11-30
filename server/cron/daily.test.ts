import { beforeEach, describe, expect, it, vi } from "vitest";
import { MAX_REMINDERS } from "@/lib/constants";
import { createFakeDb } from "@/tests/helpers/fake-db";
import { payloadsOf } from "@/tests/helpers/db-payloads";
import { runDailyJobs } from "./daily";

let fake = createFakeDb();
const mocks = vi.hoisted(() => ({
  executeAccountDeletion: vi.fn(),
  processDueBatches: vi.fn(),
}));

vi.mock("@/server/db", () => ({ getDb: () => fake.db }));
vi.mock("@/server/deletion/execute-deletion", () => ({ executeAccountDeletion: mocks.executeAccountDeletion }));
vi.mock("@/server/offers/process-batches", () => ({ processDueBatches: mocks.processDueBatches }));

const DAY = 86_400_000;

describe("runDailyJobs", () => {
  beforeEach(() => {
    fake = createFakeDb();
    vi.clearAllMocks();
    mocks.processDueBatches.mockResolvedValue({ processedBatches: 2, sentOffers: 5 });
  });

  it("returns zero counts and still runs batch processing when nothing is due", async () => {
    const res = await runDailyJobs();
    expect(res).toEqual({
      expiredOffers: 0,
      remindedRequests: 0,
      expiredClaims: 0,
      deletedUsers: 0,
      processedBatches: 2,
      sentOffers: 5,
    });
    expect(mocks.executeAccountDeletion).not.toHaveBeenCalled();
  });

  it("expires offers, claims and consent requests and counts what changed", async () => {
    // expired offers, stale requests, expired claims, consent update, due users
    fake.queue([{ id: "o1" }, { id: "o2" }], [], [{ id: "c1" }], [], []);
    const res = await runDailyJobs();
    expect(res.expiredOffers).toBe(2);
    expect(res.expiredClaims).toBe(1);
    expect(payloadsOf(fake, "update")).toEqual([
      { verificationStatus: "Expired" },
      { status: "expired" },
      { status: "expired" },
    ]);
  });

  it("reminds every active member of the org and bumps the counter", async () => {
    const old = new Date(Date.now() - 10 * DAY);
    fake.queue(
      [],
      [{ id: "vr1", orgId: "org-1", reminderCount: 1, lastRemindedAt: old }],
      [], // update vr
      [{ userId: "m1" }, { userId: "m2" }], // members
    );
    const res = await runDailyJobs();
    expect(res.remindedRequests).toBe(1);
    const updates = payloadsOf(fake, "update") as Array<Record<string, unknown>>;
    expect(updates[1]).toMatchObject({ reminderCount: 2 });
    const notes = payloadsOf(fake, "insert") as Array<Record<string, unknown>>;
    expect(notes.map((n) => n.userId)).toEqual(["m1", "m2"]);
    expect(notes[0]).toMatchObject({ type: "verification.reminder", href: "/hr/queue" });
    expect(MAX_REMINDERS).toBeGreaterThan(1);
  });

  it("skips a request that was already reminded inside the cutoff window", async () => {
    const recent = new Date(Date.now() - DAY);
    fake.queue([], [{ id: "vr1", orgId: "org-1", reminderCount: 1, lastRemindedAt: recent }]);
    await runDailyJobs();
    expect(payloadsOf(fake, "insert")).toHaveLength(0);
    // offers, claims and consent updates only
    expect(payloadsOf(fake, "update")).toHaveLength(3);
  });

  it("does not notify when a stale request has no org", async () => {
    fake.queue([], [{ id: "vr1", orgId: null, reminderCount: 0, lastRemindedAt: null }]);
    await runDailyJobs();
    expect(payloadsOf(fake, "insert")).toHaveLength(0);
    expect((payloadsOf(fake, "update") as Array<Record<string, unknown>>)[1]).toMatchObject({ reminderCount: 1 });
  });

  it("runs account deletion for each user whose grace period ended", async () => {
    fake.queue([], [], [], [], [{ id: "u1" }, { id: "u2" }]);
    const res = await runDailyJobs();
    expect(res.deletedUsers).toBe(2);
    expect(mocks.executeAccountDeletion.mock.calls.map((c) => c[0])).toEqual(["u1", "u2"]);
  });
});
