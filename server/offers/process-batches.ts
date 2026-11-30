import "server-only";
import { and, eq, inArray, isNull, lte } from "drizzle-orm";
import { getEnv } from "@/lib/env";
import { appendAuditEntry } from "@/server/audit/append-audit-entry";
import { getDb, type AppDb } from "@/server/db";
import { notification, offer, offerBatch, userEmail } from "@/server/db/schema";
import { sendEmail } from "@/server/email/mailer";

type BatchRow = typeof offerBatch.$inferSelect;
type OfferRow = typeof offer.$inferSelect;

/** Maps candidate emails that already have an Offerprint account to their user ids. */
async function mapEmailsToUserIds(db: AppDb, offers: readonly OfferRow[]): Promise<Map<string, string>> {
  const emails = offers.map((o) => o.candidateEmail).filter((e): e is string => Boolean(e));
  const linkedUsers =
    emails.length > 0
      ? await db
          .select({ email: userEmail.email, userId: userEmail.userId })
          .from(userEmail)
          .where(inArray(userEmail.email, emails))
      : [];
  return new Map(linkedUsers.map((row) => [row.email, row.userId]));
}

/** Marks the batch sent, links accounts, notifies candidates and audits, unless another worker already claimed it. */
async function markBatchSent(
  db: AppDb,
  params: { batch: BatchRow; offers: readonly OfferRow[]; emailToUserId: ReadonlyMap<string, string>; now: Date },
): Promise<void> {
  const { batch, offers, emailToUserId, now } = params;
  await db.transaction(async (tx) => {
    const [updatedBatch] = await tx
      .update(offerBatch)
      .set({ status: "sent", sentAt: now })
      .where(and(eq(offerBatch.id, batch.id), eq(offerBatch.status, "scheduled")))
      .returning({ id: offerBatch.id });

    if (!updatedBatch) {
      return;
    }

    for (const item of offers) {
      const candidateUserId =
        item.candidateUserId ??
        (item.candidateEmail ? emailToUserId.get(item.candidateEmail) ?? null : null);

      await tx.update(offer).set({ sentAt: now, candidateUserId }).where(eq(offer.id, item.id));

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
        payload: { orgId: batch.orgId, count: offers.length },
      },
      tx,
    );
  });
}

/** Emails each candidate a login link (existing account) or a signup link; .example addresses are skipped. */
async function emailBatchCandidates(
  offers: readonly OfferRow[],
  emailToUserId: ReadonlyMap<string, string>,
  baseUrl: string,
): Promise<void> {
  for (const item of offers) {
    if (!item.candidateEmail || item.candidateEmail.endsWith(".example")) {
      continue;
    }
    const hasAccount = Boolean(item.candidateUserId || emailToUserId.has(item.candidateEmail));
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

  const baseUrl = getEnv().APP_URL.replace(/\/$/, "");
  let sentOffers = 0;

  for (const batch of dueBatches) {
    const batchOffers = await db
      .select()
      .from(offer)
      .where(and(eq(offer.batchId, batch.id), isNull(offer.deletedAt), isNull(offer.sentAt)));

    const emailToUserId = await mapEmailsToUserIds(db, batchOffers);
    await markBatchSent(db, { batch, offers: batchOffers, emailToUserId, now });
    sentOffers += batchOffers.length;
    await emailBatchCandidates(batchOffers, emailToUserId, baseUrl);
  }

  return { processedBatches: dueBatches.length, sentOffers };
}
