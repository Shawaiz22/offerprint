import { beforeEach, describe, expect, it, vi } from "vitest";
import { computeAuditHash, GENESIS_PREV_HASH } from "@/lib/crypto/audit-chain";
import { createFakeDb } from "@/tests/helpers/fake-db";
import { payloadsOf } from "@/tests/helpers/db-payloads";
import { appendAuditEntry } from "./append-audit-entry";

let fake = createFakeDb();

vi.mock("@/server/db", () => ({ getDb: () => fake.db }));

const input = {
  actorUserId: "u1",
  actorRole: "candidate",
  action: "offer.flagged",
  entityType: "offer",
  entityId: "o1",
  payload: { flag: "not_me" },
};

describe("appendAuditEntry (fake db)", () => {
  beforeEach(() => {
    fake = createFakeDb();
  });

  it("starts the chain from the genesis hash when the log is empty", async () => {
    fake.queue([], [], [{ seq: 1 }]);
    await appendAuditEntry(input);

    const [row] = payloadsOf(fake, "insert") as Array<Record<string, unknown>>;
    expect(row.seq).toBe(1);
    expect(row.prevHash).toBe(GENESIS_PREV_HASH);
    expect(row.hash).toBe(
      computeAuditHash(GENESIS_PREV_HASH, {
        seq: 1,
        at: row.at as Date,
        actorUserId: "u1",
        actorRole: "candidate",
        action: "offer.flagged",
        entityType: "offer",
        entityId: "o1",
        payload: { flag: "not_me" },
      }),
    );
    expect(fake.db.transaction).toHaveBeenCalledTimes(1);
  });

  it("links the new entry to the last stored hash and increments seq", async () => {
    fake.queue([], [{ seq: 41, hash: "last-hash" }], [{ seq: 42 }]);
    const inserted = await appendAuditEntry(input);

    const [row] = payloadsOf(fake, "insert") as Array<Record<string, unknown>>;
    expect(row.seq).toBe(42);
    expect(row.prevHash).toBe("last-hash");
    expect(inserted).toEqual({ seq: 42 });
  });

  it("reuses the caller's transaction instead of opening a new one", async () => {
    const outer = createFakeDb();
    outer.queue([], [{ seq: 7, hash: "h7" }], [{ seq: 8 }]);
    await appendAuditEntry(input, outer.db as never);

    expect(fake.db.transaction).not.toHaveBeenCalled();
    const [row] = payloadsOf(outer, "insert") as Array<Record<string, unknown>>;
    expect(row.seq).toBe(8);
    expect(row.prevHash).toBe("h7");
  });
});
