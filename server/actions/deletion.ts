"use server";

import { and, eq, isNull } from "drizzle-orm";
import { revalidatePath } from "next/cache";
import { DELETION_GRACE_DAYS } from "@/lib/constants";
import { appendAuditEntry } from "@/server/audit/append-audit-entry";
import { getSessionContext, type ActionResult } from "@/server/auth/guards";
import { getDb } from "@/server/db";
import { notification, user } from "@/server/db/schema";

/** Schedules account deletion 7 days out (DPDP right to erasure). */
export async function requestAccountDeletionAction(): Promise<ActionResult<{ message: string }>> {
  const ctx = await getSessionContext();
  if (!ctx || ctx.user.kind !== "candidate") {
    return { ok: false, error: { code: "FORBIDDEN", message: "Candidate login required." } };
  }

  const scheduledAt = new Date(Date.now() + DELETION_GRACE_DAYS * 24 * 60 * 60_000);
  const db = getDb();
  await db
    .update(user)
    .set({ deletionScheduledAt: scheduledAt })
    .where(eq(user.id, ctx.user.id));

  await db.insert(notification).values({
    userId: ctx.user.id,
    type: "account.deletion_scheduled",
    title: "Account deletion scheduled",
    body: `Your account will be deleted and offers anonymized in ${DELETION_GRACE_DAYS} days unless you cancel.`,
    href: "/settings",
  });

  await appendAuditEntry({
    actorUserId: ctx.user.id,
    actorRole: "candidate",
    action: "user.deletion_scheduled",
    entityType: "user",
    entityId: ctx.user.id,
    payload: {},
  });

  revalidatePath("/settings");
  return { ok: true, data: { message: `Account deletion scheduled for ${scheduledAt.toISOString().slice(0, 10)}.` } };
}

/** Cancels a scheduled account deletion before the 7-day grace window ends. */
export async function cancelAccountDeletionAction(): Promise<ActionResult<null>> {
  const ctx = await getSessionContext();
  if (!ctx) {
    return { ok: false, error: { code: "UNAUTHENTICATED", message: "Log in." } };
  }

  const db = getDb();
  await db
    .update(user)
    .set({ deletionScheduledAt: null })
    .where(eq(user.id, ctx.user.id));

  revalidatePath("/settings");
  return { ok: true, data: null };
}

/** Marks all unread notifications for the current user as read. */
export async function markAllNotificationsReadAction(): Promise<ActionResult<null>> {
  const ctx = await getSessionContext();
  if (!ctx) {
    return { ok: false, error: { code: "UNAUTHENTICATED", message: "Log in." } };
  }

  const db = getDb();
  await db
    .update(notification)
    .set({ readAt: new Date() })
    .where(and(eq(notification.userId, ctx.user.id), isNull(notification.readAt)));

  revalidatePath("/notifications");
  return { ok: true, data: null };
}
