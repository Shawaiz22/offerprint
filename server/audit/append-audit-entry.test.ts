import { asc, inArray } from "drizzle-orm";
import { afterAll, describe, expect, it } from "vitest";
import { verifyAuditChain } from "@/lib/crypto/audit-chain";
import { closeDb, getDb } from "@/server/db";
import { auditEntry } from "@/server/db/schema";
import { appendAuditEntry } from "./append-audit-entry";

const hasDatabase = Boolean(process.env.DATABASE_URL);

describe("appendAuditEntry (Neon concurrency)", () => {
  const insertedSeqs: number[] = [];

  afterAll(async () => {
    if (hasDatabase && insertedSeqs.length > 0) {
      const db = getDb();
      await db.delete(auditEntry).where(inArray(auditEntry.seq, insertedSeqs));
    }
    await closeDb();
  });

  it.skipIf(!hasDatabase)(
    "keeps the audit chain valid under two concurrent appends",
    async () => {
      const db = getDb();
      const before = await db
        .select({ seq: auditEntry.seq, hash: auditEntry.hash })
        .from(auditEntry)
        .orderBy(asc(auditEntry.seq));

      const [first, second] = await Promise.all([
        appendAuditEntry({
          actorUserId: null,
          actorRole: "system",
          action: "test.concurrent_a",
          entityType: "test",
          entityId: "concurrent-1",
          payload: { n: 1 },
        }),
        appendAuditEntry({
          actorUserId: null,
          actorRole: "system",
          action: "test.concurrent_b",
          entityType: "test",
          entityId: "concurrent-2",
          payload: { n: 2 },
        }),
      ]);

      insertedSeqs.push(first.seq, second.seq);

      expect(Math.abs(first.seq - second.seq)).toBe(1);

      const allEntries = await db
        .select()
        .from(auditEntry)
        .orderBy(asc(auditEntry.seq));

      const check = verifyAuditChain(allEntries);
      expect(check.ok).toBe(true);
      if (before.length === 0) {
        expect(allEntries.length).toBe(2);
      }
    },
    20_000,
  );
});
