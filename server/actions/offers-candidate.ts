"use server";

import { and, eq, isNull } from "drizzle-orm";
import { revalidatePath } from "next/cache";
import {
  canCandidateChangeOfferStatus,
  type OfferStatus,
  type VerificationStatus,
} from "@/lib/offers/status-rules";
import { appendAuditEntry } from "@/server/audit/append-audit-entry";
import { getSessionContext, type ActionResult } from "@/server/auth/guards";
import { getDb } from "@/server/db";
import { dispute, membership, notification, offer } from "@/server/db/schema";

type OwnedOffer = typeof offer.$inferSelect;

/** Loads an offer only when it belongs to the candidate and is not deleted. */
async function findOwnedOffer(offerId: string, userId: string): Promise<OwnedOffer | undefined> {
  const [row] = await getDb()
    .select()
    .from(offer)
    .where(and(eq(offer.id, offerId), eq(offer.candidateUserId, userId), isNull(offer.deletedAt)))
    .limit(1);
  return row;
}

const NOT_CANDIDATE = {
  ok: false,
  error: { code: "FORBIDDEN", message: "Candidate login required." },
} as const;

/** Allows a candidate to respond to an offer (Accepted, Declined, or confirm Joined). */
export async function candidateOfferStatusAction(formData: FormData): Promise<ActionResult<null>> {
  const ctx = await getSessionContext();
  if (!ctx || ctx.user.kind !== "candidate") {
    return NOT_CANDIDATE;
  }

  const actionType = String(formData.get("actionType") ?? "");
  const row = await findOwnedOffer(String(formData.get("offerId") ?? ""), ctx.user.id);
  if (!row) {
    return { ok: false, error: { code: "NOT_FOUND", message: "Offer not found." } };
  }

  if (actionType === "confirm_joined") {
    if (row.offerStatus !== "Joined") {
      return { ok: false, error: { code: "INVALID_STATE", message: "Offer is not marked Joined." } };
    }
    await getDb().update(offer).set({ joinedConfirmedAt: new Date() }).where(eq(offer.id, row.id));
    await appendAuditEntry({
      actorUserId: ctx.user.id,
      actorRole: "candidate",
      action: "offer.joined_confirmed",
      entityType: "offer",
      entityId: row.id,
      payload: {},
    });
    revalidatePath(`/offers/${row.id}`);
    return { ok: true, data: null };
  }

  if (actionType !== "Accepted" && actionType !== "Declined") {
    return { ok: false, error: { code: "VALIDATION_ERROR", message: "Invalid status action." } };
  }

  const check = canCandidateChangeOfferStatus({
    currentStatus: row.offerStatus as OfferStatus,
    verificationStatus: row.verificationStatus as VerificationStatus,
    targetStatus: actionType,
    expiresOn: row.expiresOn,
  });
  if (!check.allowed) {
    return { ok: false, error: { code: "STATUS_BLOCKED", message: check.reason } };
  }

  await getDb().update(offer).set({ offerStatus: actionType }).where(eq(offer.id, row.id));
  await appendAuditEntry({
    actorUserId: ctx.user.id,
    actorRole: "candidate",
    action: "offer.status_changed",
    entityType: "offer",
    entityId: row.id,
    payload: { to: actionType },
  });

  revalidatePath(`/offers/${row.id}`);
  revalidatePath("/candidate");
  return { ok: true, data: null };
}

/** Tells every active member of the issuing org that the candidate flagged the offer. */
async function notifyOrgOfFlag(row: OwnedOffer, text: string): Promise<void> {
  if (!row.orgId) {
    return;
  }
  const db = getDb();
  const orgMembers = await db
    .select({ userId: membership.userId })
    .from(membership)
    .where(and(eq(membership.orgId, row.orgId), eq(membership.status, "active")));

  for (const m of orgMembers) {
    await db.insert(notification).values({
      userId: m.userId,
      type: "offer.dispute",
      title: `Candidate flagged offer ${row.code}`,
      body: text,
      href: `/offers/${row.id}`,
    });
  }
}

/** Allows a candidate to flag an offer as Not me or Details look wrong. */
export async function candidateOfferFlagAction(formData: FormData): Promise<ActionResult<null>> {
  const ctx = await getSessionContext();
  if (!ctx || ctx.user.kind !== "candidate") {
    return NOT_CANDIDATE;
  }

  const flag = String(formData.get("flag") ?? "");
  const note = String(formData.get("note") ?? "").trim().slice(0, 500);
  if (flag !== "not_me" && flag !== "details_wrong") {
    return { ok: false, error: { code: "VALIDATION_ERROR", message: "Invalid flag." } };
  }

  const row = await findOwnedOffer(String(formData.get("offerId") ?? ""), ctx.user.id);
  if (!row) {
    return { ok: false, error: { code: "NOT_FOUND", message: "Offer not found." } };
  }

  const db = getDb();
  const defaultText = flag === "not_me" ? "Candidate reported: Not me." : "Candidate reported: Details look wrong.";
  await db.update(offer).set({ candidateFlag: flag }).where(eq(offer.id, row.id));
  await db.insert(dispute).values({
    offerId: row.id,
    raisedByUserId: ctx.user.id,
    kind: flag,
    text: note || defaultText,
    status: "open",
  });

  await notifyOrgOfFlag(row, defaultText);

  await appendAuditEntry({
    actorUserId: ctx.user.id,
    actorRole: "candidate",
    action: "offer.flagged",
    entityType: "offer",
    entityId: row.id,
    payload: { flag },
  });

  revalidatePath(`/offers/${row.id}`);
  return { ok: true, data: null };
}
