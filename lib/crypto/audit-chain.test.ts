import { describe, expect, it } from "vitest";
import {
  canonicalJson,
  computeAuditHash,
  GENESIS_PREV_HASH,
  verifyAuditChain,
  type AuditEntryRecord,
} from "./audit-chain";

function makeChain(count: number): AuditEntryRecord[] {
  const entries: AuditEntryRecord[] = [];
  let prevHash = GENESIS_PREV_HASH;

  for (let seq = 1; seq <= count; seq++) {
    const input = {
      seq,
      at: new Date(Date.UTC(2026, 10, 29, 10, 0, seq)),
      actorUserId: seq === 1 ? null : `user-${seq}`,
      actorRole: seq === 1 ? "system" : "staff",
      action: `test.action_${seq}`,
      entityType: "offer",
      entityId: `offer-${seq}`,
      payload: { b: seq, a: "ok", nested: { z: true, m: seq } },
    };
    const hash = computeAuditHash(prevHash, input);
    entries.push({ ...input, prevHash, hash });
    prevHash = hash;
  }

  return entries;
}

describe("canonicalJson", () => {
  it("produces identical output regardless of object key insertion order", () => {
    const first = canonicalJson({ b: 2, a: { y: 1, x: 0 } });
    const second = canonicalJson({ a: { x: 0, y: 1 }, b: 2 });
    expect(first).toBe(second);
    expect(first).toBe('{"a":{"x":0,"y":1},"b":2}');
  });
});

describe("verifyAuditChain", () => {
  it("passes on an empty chain", () => {
    expect(verifyAuditChain([])).toEqual({
      ok: true,
      checkedCount: 0,
      lastHash: GENESIS_PREV_HASH,
    });
  });

  it("passes on a valid multi-entry chain", () => {
    const chain = makeChain(5);
    const result = verifyAuditChain(chain);
    expect(result).toEqual({
      ok: true,
      checkedCount: 5,
      lastHash: chain[4].hash,
    });
  });

  it("detects a modified payload at the exact seq", () => {
    const chain = makeChain(5);
    chain[2] = {
      ...chain[2],
      payload: { b: 999, a: "tampered" },
    };

    const result = verifyAuditChain(chain);
    expect(result).toEqual({
      ok: false,
      brokenSeq: 3,
      reason: "hash mismatch",
    });
  });

  it("detects a broken prevHash link at the exact seq", () => {
    const chain = makeChain(4);
    chain[1] = {
      ...chain[1],
      prevHash: "f".repeat(64),
    };

    const result = verifyAuditChain(chain);
    expect(result).toEqual({
      ok: false,
      brokenSeq: 2,
      reason: "prev_hash does not match preceding entry hash",
    });
  });

  it("detects a deleted entry (sequence gap)", () => {
    const chain = makeChain(4);
    const withGap = [chain[0], chain[2], chain[3]];

    const result = verifyAuditChain(withGap);
    expect(result).toEqual({
      ok: false,
      brokenSeq: 3,
      reason: "Unexpected sequence jump from 1 to 3",
    });
  });
});
