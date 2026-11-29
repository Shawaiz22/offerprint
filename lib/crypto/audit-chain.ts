import { createHash } from "node:crypto";

export const GENESIS_PREV_HASH = "0".repeat(64);

export interface AuditEntryInput {
  seq: number;
  at: Date | string;
  actorUserId: string | null;
  actorRole: string;
  action: string;
  entityType: string;
  entityId: string;
  payload: Record<string, unknown>;
}

export interface AuditEntryRecord extends AuditEntryInput {
  prevHash: string;
  hash: string;
}

export type AuditChainCheckResult =
  | { ok: true; checkedCount: number; lastHash: string }
  | { ok: false; brokenSeq: number; reason: string };

function normalizeForCanonicalJson(value: unknown): unknown {
  if (value instanceof Date) {
    return value.toISOString();
  }
  if (Array.isArray(value)) {
    return value.map(normalizeForCanonicalJson);
  }
  if (value !== null && typeof value === "object") {
    const record = value as Record<string, unknown>;
    const sorted: Record<string, unknown> = {};
    for (const key of Object.keys(record).sort()) {
      const child = record[key];
      if (child !== undefined) {
        sorted[key] = normalizeForCanonicalJson(child);
      }
    }
    return sorted;
  }
  return value;
}

/** Serializes any JSON-compatible value with deterministic sorted object keys. */
export function canonicalJson(value: unknown): string {
  return JSON.stringify(normalizeForCanonicalJson(value));
}

function toIsoTimestamp(at: Date | string): string {
  if (at instanceof Date) {
    return at.toISOString();
  }
  const parsed = new Date(at);
  if (Number.isNaN(parsed.getTime())) {
    throw new Error(`Invalid audit timestamp: ${at}`);
  }
  return parsed.toISOString();
}

/** Computes the SHA-256 hash linking an audit entry to the previous entry's hash. */
export function computeAuditHash(prevHash: string, entry: AuditEntryInput): string {
  const canonicalBody = canonicalJson({
    seq: entry.seq,
    at: toIsoTimestamp(entry.at),
    actorUserId: entry.actorUserId,
    actorRole: entry.actorRole,
    action: entry.action,
    entityType: entry.entityType,
    entityId: entry.entityId,
    payload: entry.payload,
  });

  return createHash("sha256")
    .update(prevHash + canonicalBody, "utf8")
    .digest("hex");
}

/** Verifies an ordered slice of audit entries and returns the first broken seq if tampered. */
export function verifyAuditChain(
  entries: readonly AuditEntryRecord[],
  expectedStartPrevHash: string = GENESIS_PREV_HASH,
): AuditChainCheckResult {
  let expectedPrevHash = expectedStartPrevHash;
  let lastSeq: number | null = null;

  for (const entry of entries) {
    if (lastSeq !== null && entry.seq !== lastSeq + 1) {
      return {
        ok: false,
        brokenSeq: entry.seq,
        reason: `Unexpected sequence jump from ${lastSeq} to ${entry.seq}`,
      };
    }
    if (entry.prevHash !== expectedPrevHash) {
      return {
        ok: false,
        brokenSeq: entry.seq,
        reason: "prev_hash does not match preceding entry hash",
      };
    }

    const expectedHash = computeAuditHash(expectedPrevHash, entry);
    if (entry.hash !== expectedHash) {
      return {
        ok: false,
        brokenSeq: entry.seq,
        reason: "hash mismatch",
      };
    }

    expectedPrevHash = entry.hash;
    lastSeq = entry.seq;
  }

  return {
    ok: true,
    checkedCount: entries.length,
    lastHash: expectedPrevHash,
  };
}
