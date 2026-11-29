import "server-only";
import { and, eq, inArray, isNull, lte } from "drizzle-orm";
import { getEnv } from "@/lib/env";
import { appendAuditEntry } from "@/server/audit/append-audit-entry";
import { getDb } from "@/server/db";
import { notification, offer, offerBatch, userEmail } from "@/server/db/schema";
import { sendEmail } from "@/server/email/mailer";

/** Processes all scheduled offer batches whose undo window has elapsed, sending emails and notifications. */
export async function processDueBatches(): Promise<{ processedBatches: number; sentOffers: number }> {
  const db = getDb();
  const now = new Date();

  const dueBatches = await db
    .select()
    .from(offerBatch)
    .where(and(eq(offerBatch.status, "scheduled"), lte(offerBatch.sendAfter, now)));

  if (dueBatches.length === 0) {
    return { processedBatches: 0, sentOffers: 0 };
  }

  const env = getEnv();
  const baseUrl = env.APP_URL.replace(/\/$/, "");
  let sentOffers = 0;

  for (const batch of dueBatches) {
    const batchOffers = await db
      .select()
      .from(offer)
      .where(and(eq(offer.batchId, batch.id), isNull(offer.deletedAt), isNull(offer.sentAt)));

    const emails = batchOffers
      .map((o) => o.candidateEmail)
      .filter((e): e is string => Boolean(e));

    const linkedUsers =
      emails.length > 0
        ? await db
            .select({ email: userEmail.email, userId: userEmail.userId })
            .from(userEmail)
            .where(inArray(userEmail.email, emails))
        : [];

    const emailToUserId = new Map<string, string>();
    for (const row of linkedUsers) {
      emailToUserId.set(row.email, row.userId);
    }

    await db.transaction(async (tx) => {
      const [updatedBatch] = await tx
        .update(offerBatch)
        .set({ status: "sent", sentAt: now })
        .where(and(eq(offerBatch.id, batch.id), eq(offerBatch.status, "scheduled")))
        .returning({ id: offerBatch.id });

      if (!updatedBatch) {
        return;
      }

      for (const item of batchOffers) {
        const candidateUserId =
          item.candidateUserId ??
          (item.candidateEmail ? emailToUserId.get(item.candidateEmail) ?? null : null);

        await tx
          .update(offer)
          .set({
            sentAt: now,
            candidateUserId,
          })
          .where(eq(offer.id, item.id));

        if (candidateUserId) {
          await tx.insert(notification).values({
            userId: candidateUserId,
            type: "offer.issued",
            title: `New offer from ${item.issuerNameAtIssue}`,
            body: "Log in to Offerprint to review and respond to your offer.",
            href: `/offers/${item.id}`,
          });
        }
      }

      await appendAuditEntry(
        {
          actorUserId: null,
          actorRole: "system",
          action: "offer_batch.sent",
          entityType: "offer_batch",
          entityId: batch.id,
          payload: { orgId: batch.orgId, count: batchOffers.length },
        },
        tx,
      );
    });

    for (const item of batchOffers) {
      sentOffers++;
      if (!item.candidateEmail || item.candidateEmail.endsWith(".example")) {
        continue;
      }
      const hasAccount = Boolean(
        item.candidateUserId || emailToUserId.has(item.candidateEmail),
      );
      const text = hasAccount
        ? `You have a new offer from ${item.issuerNameAtIssue}. Log in to view it: ${baseUrl}/login`
        : `${item.issuerNameAtIssue} issued you an offer on Offerprint. Sign up with this email to view it: ${baseUrl}/signup`;

      await sendEmail({
        to: item.candidateEmail,
        subject: `Offer from ${item.issuerNameAtIssue} on Offerprint`,
        text,
      }).catch(() => undefined);
    }
  }

  return { processedBatches: dueBatches.length, sentOffers };
}
