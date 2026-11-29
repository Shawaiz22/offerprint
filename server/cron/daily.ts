import "server-only";
import { and, eq, inArray, isNotNull, isNull, lt, lte } from "drizzle-orm";
import { MAX_REMINDERS, REMINDER_AFTER_DAYS } from "@/lib/constants";
import { getDb } from "@/server/db";
import {
  consentRequest,
  membership,
  notification,
  offer,
  orgClaim,
  user,
  verificationRequest,
} from "@/server/db/schema";
import { executeAccountDeletion } from "@/server/deletion/execute-deletion";
import { processDueBatches } from "@/server/offers/process-batches";

/** Runs all daily maintenance jobs: expirations, reminders, due batches, and scheduled deletions. */
export async function runDailyJobs() {
  const db = getDb();
  const now = new Date();
  const todayIso = now.toISOString().slice(0, 10);

  // 1. Expire offers past expires_on
  const expiredOffers = await db
    .update(offer)
    .set({ verificationStatus: "Expired" })
    .where(
      and(
        eq(offer.offerStatus, "Offered"),
        eq(offer.verificationStatus, "Verified"),
        isNotNull(offer.expiresOn),
        lt(offer.expiresOn, todayIso),
        isNull(offer.deletedAt),
      ),
    )
    .returning({ id: offer.id });

  // 2. Send verification reminders after 3 days (max 3)
  const reminderCutoff = new Date(now.getTime() - REMINDER_AFTER_DAYS * 24 * 60 * 60_000);
  const staleRequests = await db
    .select()
    .from(verificationRequest)
    .where(
      and(
        eq(verificationRequest.status, "open"),
        isNotNull(verificationRequest.orgId),
        lt(verificationRequest.reminderCount, MAX_REMINDERS),
        lt(verificationRequest.createdAt, reminderCutoff),
      ),
    );

  for (const vr of staleRequests) {
    if (vr.lastRemindedAt && vr.lastRemindedAt > reminderCutoff) {
      continue;
    }
    await db
      .update(verificationRequest)
      .set({ reminderCount: vr.reminderCount + 1, lastRemindedAt: now })
      .where(eq(verificationRequest.id, vr.id));

    if (vr.orgId) {
      const admins = await db
        .select({ userId: membership.userId })
        .from(membership)
        .where(and(eq(membership.orgId, vr.orgId), eq(membership.status, "active")));
      for (const a of admins) {
        await db.insert(notification).values({
          userId: a.userId,
          type: "verification.reminder",
          title: "Verification request waiting",
          body: "A candidate submission has been waiting for over 3 days.",
          href: "/hr/queue",
        });
      }
    }
  }

  // 3. Expire pending org claims past expires_at
  const expiredClaims = await db
    .update(orgClaim)
    .set({ status: "expired" })
    .where(
      and(
        inArray(orgClaim.status, ["pending", "needs_info"]),
        lte(orgClaim.expiresAt, now),
      ),
    )
    .returning({ id: orgClaim.id });

  // 4. Mark lapsed consent requests
  await db
    .update(consentRequest)
    .set({ status: "expired" })
    .where(and(eq(consentRequest.status, "pending"), lte(consentRequest.expiresAt, now)));

  // 5. Run due account deletions
  const dueUsers = await db
    .select({ id: user.id })
    .from(user)
    .where(
      and(
        isNotNull(user.deletionScheduledAt),
        lte(user.deletionScheduledAt, now),
        isNull(user.deletedAt),
      ),
    );

  for (const u of dueUsers) {
    await executeAccountDeletion(u.id);
  }

  // 6. Process due offer batches
  const batchResult = await processDueBatches();

  return {
    expiredOffers: expiredOffers.length,
    remindedRequests: staleRequests.length,
    expiredClaims: expiredClaims.length,
    deletedUsers: dueUsers.length,
    ...batchResult,
  };
}
