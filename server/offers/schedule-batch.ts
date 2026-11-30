import "server-only";
import { Client } from "@upstash/qstash";
import { eq } from "drizzle-orm";
import { getEnv } from "@/lib/env";
import { getDb, type AppDb } from "@/server/db";
import { offerBatch } from "@/server/db/schema";
import type { IssuerContext } from "@/server/offers/issuer-context";

type Tx = Parameters<Parameters<AppDb["transaction"]>[0]>[0];

async function publishBatchSend(batchId: string, delaySeconds: number): Promise<string | null> {
  const env = getEnv();
  if (!env.QSTASH_TOKEN || !env.APP_URL) {
    return null;
  }
  try {
    const client = new Client({
      token: env.QSTASH_TOKEN,
      baseUrl: env.QSTASH_URL || undefined,
    });
    const res = await client.publishJSON({
      url: `${env.APP_URL.replace(/\/$/, "")}/api/jobs/send-batch`,
      body: { batchId },
      delay: Math.max(1, Math.ceil(delaySeconds)),
    });
    return res.messageId ?? null;
  } catch {
    return null;
  }
}

/** Inserts a scheduled batch row that sends after the org's undo window; returns its id and send time. */
export async function insertScheduledBatch(
  tx: Tx,
  issuer: IssuerContext,
  rowCount: number,
): Promise<{ batchId: string; sendAfter: Date }> {
  const sendAfter = new Date(Date.now() + issuer.org.undoWindowMinutes * 60_000);
  const [batch] = await tx
    .insert(offerBatch)
    .values({ orgId: issuer.org.id, createdBy: issuer.mem.id, rowCount, status: "scheduled", sendAfter })
    .returning({ id: offerBatch.id });
  return { batchId: batch.id, sendAfter };
}

/** Asks QStash to send the batch when the undo window ends and stores the message id; sending still works from cron if QStash is unavailable. */
export async function scheduleBatchSend(batchId: string, undoWindowMinutes: number): Promise<void> {
  const qstashMessageId = await publishBatchSend(batchId, undoWindowMinutes * 60);
  if (qstashMessageId) {
    await getDb().update(offerBatch).set({ qstashMessageId }).where(eq(offerBatch.id, batchId));
  }
}
