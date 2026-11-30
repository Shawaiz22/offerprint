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

type Db = ReturnType<typeof getDb>;

const DAY_MS = 24 * 60 * 60_000;

async function expireOffers(db: Db, todayIso: string): Promise<number> {
  const expired = await db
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
  return expired.length;
}

/** Reminds the org's active members about verification requests waiting longer than the cutoff (max reminders per request). */
async function sendVerificationReminders(db: Db, now: Date): Promise<number> {
  const reminderCutoff = new Date(now.getTime() - REMINDER_AFTER_DAYS * DAY_MS);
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
      const members = await db
        .select({ userId: membership.userId })
        .from(membership)
        .where(and(eq(membership.orgId, vr.orgId), eq(membership.status, "active")));
      for (const member of members) {
        await db.insert(notification).values({
          userId: member.userId,
          type: "verification.reminder",
          title: "Verification request waiting",
          body: "A candidate submission has been waiting for over 3 days.",
          href: "/hr/queue",
        });
      }
    }
  }
  return staleRequests.length;
}

async function expireOrgClaimsAndConsentRequests(db: Db, now: Date): Promise<number> {
  const expiredClaims = await db
    .update(orgClaim)
    .set({ status: "expired" })
    .where(and(inArray(orgClaim.status, ["pending", "needs_info"]), lte(orgClaim.expiresAt, now)))
    .returning({ id: orgClaim.id });

  await db
    .update(consentRequest)
    .set({ status: "expired" })
    .where(and(eq(consentRequest.status, "pending"), lte(consentRequest.expiresAt, now)));

  return expiredClaims.length;
}

async function runDueAccountDeletions(db: Db, now: Date): Promise<number> {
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
  return dueUsers.length;
}

/** Runs all daily maintenance jobs: expirations, reminders, due batches, and scheduled deletions. */
export async function runDailyJobs() {
  const db = getDb();
  const now = new Date();

  const expiredOffers = await expireOffers(db, now.toISOString().slice(0, 10));
  const remindedRequests = await sendVerificationReminders(db, now);
  const expiredClaims = await expireOrgClaimsAndConsentRequests(db, now);
  const deletedUsers = await runDueAccountDeletions(db, now);
  const batchResult = await processDueBatches();

  return { expiredOffers, remindedRequests, expiredClaims, deletedUsers, ...batchResult };
}
