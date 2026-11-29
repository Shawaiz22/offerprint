import "server-only";
import { desc, sql } from "drizzle-orm";
import { computeAuditHash, GENESIS_PREV_HASH } from "@/lib/crypto/audit-chain";
import { getDb, type AppDb } from "@/server/db";
import { auditEntry } from "@/server/db/schema";

const AUDIT_CHAIN_ADVISORY_LOCK_KEY = 72839104;

export interface AppendAuditInput {
  actorUserId: string | null;
  actorRole: string;
  action: string;
  entityType: string;
  entityId: string;
  payload: Record<string, unknown>;
}

type DbExecutor = Pick<AppDb, "select" | "insert" | "execute">;

async function appendInsideExecutor(
  tx: DbExecutor,
  input: AppendAuditInput,
): Promise<typeof auditEntry.$inferSelect> {
  await tx.execute(sql`SELECT pg_advisory_xact_lock(${AUDIT_CHAIN_ADVISORY_LOCK_KEY})`);

  const [lastEntry] = await tx
    .select({ seq: auditEntry.seq, hash: auditEntry.hash })
    .from(auditEntry)
    .orderBy(desc(auditEntry.seq))
    .limit(1);

  const nextSeq = (lastEntry?.seq ?? 0) + 1;
  const prevHash = lastEntry?.hash ?? GENESIS_PREV_HASH;
  const at = new Date();

  const hash = computeAuditHash(prevHash, {
    seq: nextSeq,
    at,
    actorUserId: input.actorUserId,
    actorRole: input.actorRole,
    action: input.action,
    entityType: input.entityType,
    entityId: input.entityId,
    payload: input.payload,
  });

  const [inserted] = await tx
    .insert(auditEntry)
    .values({
      seq: nextSeq,
      at,
      actorUserId: input.actorUserId,
      actorRole: input.actorRole,
      action: input.action,
      entityType: input.entityType,
      entityId: input.entityId,
      payload: input.payload,
      prevHash,
      hash,
    })
    .returning();

  return inserted;
}

/** Appends a tamper-evident entry to the hash-chained audit log using a serialized transaction. */
export async function appendAuditEntry(
  input: AppendAuditInput,
  tx?: DbExecutor,
): Promise<typeof auditEntry.$inferSelect> {
  if (tx) {
    return appendInsideExecutor(tx, input);
  }
  const db = getDb();
  return db.transaction(async (innerTx) => appendInsideExecutor(innerTx, input));
}
