"use server";

import { and, eq, isNull } from "drizzle-orm";
import { revalidatePath } from "next/cache";
import { appendAuditEntry } from "@/server/audit/append-audit-entry";
import type { ActionResult } from "@/server/auth/guards";
import { getDb } from "@/server/db";
import { offer, offerBatch } from "@/server/db/schema";
import { requireIssuer } from "@/server/offers/issuer-context";
import { processDueBatches } from "@/server/offers/process-batches";

/** Undoes a scheduled batch before it is sent, soft-deleting its offers. */
export async function undoBatchAction(formData: FormData): Promise<ActionResult<null>> {
  const issuerRes = await requireIssuer();
  if (!issuerRes.ok) {
    return issuerRes;
  }
  const { userId, org, mem } = issuerRes.data;

  const batchId = String(formData.get("batchId") ?? "");
  const db = getDb();
  const [batch] = await db
    .select()
    .from(offerBatch)
    .where(and(eq(offerBatch.id, batchId), eq(offerBatch.orgId, org.id)))
    .limit(1);

  if (!batch || batch.status !== "scheduled") {
    return {
      ok: false,
      error: { code: "CANNOT_UNDO", message: "This batch has already been sent or undone." },
    };
  }

  const now = new Date();
  await db.transaction(async (tx) => {
    await tx
      .update(offerBatch)
      .set({ status: "undone" })
      .where(and(eq(offerBatch.id, batch.id), eq(offerBatch.status, "scheduled")));

    await tx
      .update(offer)
      .set({ deletedAt: now })
      .where(and(eq(offer.batchId, batch.id), isNull(offer.deletedAt)));

    await appendAuditEntry(
      {
        actorUserId: userId,
        actorRole: mem.role,
        action: "offer_batch.undone",
        entityType: "offer_batch",
        entityId: batch.id,
        payload: { orgId: org.id },
      },
      tx,
    );
  });

  revalidatePath(`/hr/batches/${batch.id}`);
  revalidatePath("/hr");
  return { ok: true, data: null };
}

/** Sends a scheduled batch immediately instead of waiting for the undo window. */
export async function sendBatchNowAction(formData: FormData): Promise<ActionResult<null>> {
  const issuerRes = await requireIssuer();
  if (!issuerRes.ok) {
    return issuerRes;
  }
  const { org } = issuerRes.data;

  const batchId = String(formData.get("batchId") ?? "");
  await getDb()
    .update(offerBatch)
    .set({ sendAfter: new Date() })
    .where(
      and(
        eq(offerBatch.id, batchId),
        eq(offerBatch.orgId, org.id),
        eq(offerBatch.status, "scheduled"),
      ),
    );

  await processDueBatches();
  revalidatePath(`/hr/batches/${batchId}`);
  revalidatePath("/hr");
  return { ok: true, data: null };
}
