import { beforeEach, describe, expect, it, vi } from "vitest";
import { computeAuditHash, GENESIS_PREV_HASH } from "@/lib/crypto/audit-chain";
import { createFakeDb } from "@/tests/helpers/fake-db";
import { getPlatformStats, getVerifiedRoleAggregates, runFullAuditChainCheck } from "./insights";

let fake = createFakeDb();

vi.mock("@/server/db", () => ({ getDb: () => fake.db }));

function ctcRows(orgName: string, role: string, ctcs: number[]) {
  return ctcs.map((annualCtc) => ({ orgName, role, annualCtc }));
}

function buildChain(length: number, startSeq = 1, startPrev = GENESIS_PREV_HASH) {
  const entries = [];
  let prev = startPrev;
  for (let i = 0; i < length; i++) {
    const base = {
      seq: startSeq + i,
      at: new Date("2026-11-01T00:00:00Z"),
      actorUserId: null,
      actorRole: "system",
      action: "test.entry",
      entityType: "test",
      entityId: `e-${startSeq + i}`,
      payload: {},
    };
    const hash = computeAuditHash(prev, base);
    entries.push({ ...base, prevHash: prev, hash });
    prev = hash;
  }
  return entries;
}

describe("getVerifiedRoleAggregates", () => {
  beforeEach(() => {
    fake = createFakeDb();
  });

  it("hides groups smaller than the k-anonymity minimum", async () => {
    fake.queue([...ctcRows("Nimbus Ledger", "SDE", [900000, 1000000]), ...ctcRows("Nimbus Ledger", "Analyst", [500000, 600000, 700000])]);
    const res = await getVerifiedRoleAggregates();
    expect(res).toEqual([
      { orgName: "Nimbus Ledger", role: "Analyst", count: 3, minCtc: 500000, medianCtc: 600000, maxCtc: 700000 },
    ]);
  });

  it("groups case-insensitively and sorts the largest group first", async () => {
    fake.queue([
      ...ctcRows("Nimbus Ledger", "sde", [1, 2, 3]),
      ...ctcRows("NIMBUS LEDGER", "SDE", [4]),
      ...ctcRows("Orbit", "Designer", [10, 20, 30]),
    ]);
    const res = await getVerifiedRoleAggregates();
    expect(res.map((g) => [g.orgName, g.count])).toEqual([
      ["Nimbus Ledger", 4],
      ["Orbit", 3],
    ]);
    expect(res[0]).toMatchObject({ minCtc: 1, maxCtc: 4, medianCtc: 3 });
  });

  it("returns an empty list when no verified offers exist", async () => {
    expect(await getVerifiedRoleAggregates()).toEqual([]);
  });
});

describe("getPlatformStats", () => {
  it("returns the SQL aggregate rows unchanged", async () => {
    fake = createFakeDb();
    const rows = [{ orgName: "Nimbus Ledger", totalOffers: 4, verifiedCount: 3, acceptedCount: 1, withdrawnCount: 0 }];
    fake.queue(rows);
    expect(await getPlatformStats()).toEqual(rows);
  });
});

describe("runFullAuditChainCheck", () => {
  beforeEach(() => {
    fake = createFakeDb();
  });

  it("passes an empty log", async () => {
    expect(await runFullAuditChainCheck()).toEqual({ ok: true, checkedCount: 0 });
  });

  it("verifies a short chain in one page", async () => {
    fake.queue(buildChain(3));
    expect(await runFullAuditChainCheck()).toEqual({ ok: true, checkedCount: 3 });
    expect(fake.history).toHaveLength(1);
  });

  it("continues across full pages using the last hash and seq", async () => {
    const all = buildChain(1002);
    fake.queue(all.slice(0, 1000), all.slice(1000));
    expect(await runFullAuditChainCheck()).toEqual({ ok: true, checkedCount: 1002 });
    expect(fake.history).toHaveLength(2);
  });

  it("stops at an empty page after a full page", async () => {
    fake.queue(buildChain(1000), []);
    expect(await runFullAuditChainCheck()).toEqual({ ok: true, checkedCount: 1000 });
  });

  it("reports the first tampered entry", async () => {
    const chain = buildChain(3);
    chain[1] = { ...chain[1], action: "test.tampered" };
    fake.queue(chain);
    expect(await runFullAuditChainCheck()).toMatchObject({ ok: false, brokenSeq: 2, reason: "hash mismatch" });
  });
});
