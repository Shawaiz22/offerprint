"use server";

import { and, eq, inArray, isNull } from "drizzle-orm";
import { revalidatePath } from "next/cache";
import { appendAuditEntry } from "@/server/audit/append-audit-entry";
import { getSessionContext, type ActionResult, type SessionContext } from "@/server/auth/guards";
import { readConsentDays, readConsentFields } from "@/server/consent/form-input";
import { getDb } from "@/server/db";
import { consentGrant, consentRequest, offer, userEmail } from "@/server/db/schema";

type ConsentRequestRow = typeof consentRequest.$inferSelect;

async function declineRequest(ctx: SessionContext, req: ConsentRequestRow): Promise<ActionResult<null>> {
  await getDb()
    .update(consentRequest)
    .set({ status: "declined", candidateUserId: ctx.user.id, decidedAt: new Date() })
    .where(eq(consentRequest.id, req.id));

  await appendAuditEntry({
    actorUserId: ctx.user.id,
    actorRole: "candidate",
    action: "consent.declined",
    entityType: "consent_request",
    entityId: req.id,
    payload: {},
  });

  revalidatePath("/candidate");
  return { ok: true, data: null };
}

/** Grants the chosen fields on the candidate's own chosen offers until the chosen expiry. */
async function approveRequest(
  ctx: SessionContext,
  req: ConsentRequestRow,
  formData: FormData,
): Promise<ActionResult<null>> {
  const offerIds = formData.getAll("offerIds").map(String).filter(Boolean);
  const fields = readConsentFields(formData);
  const days = readConsentDays(formData);

  if (offerIds.length === 0 || fields.length === 0) {
    return {
      ok: false,
      error: { code: "VALIDATION_ERROR", message: "Select at least one offer and one field." },
    };
  }

  const db = getDb();
  const ownedOffers = await db
    .select({ id: offer.id })
    .from(offer)
    .where(
      and(eq(offer.candidateUserId, ctx.user.id), inArray(offer.id, offerIds), isNull(offer.deletedAt)),
    );
  if (ownedOffers.length === 0) {
    return { ok: false, error: { code: "NOT_FOUND", message: "No matching offers selected." } };
  }

  const now = new Date();
  const expiresAt = new Date(now.getTime() + days * 24 * 60 * 60_000);

  await db.transaction(async (tx) => {
    await tx
      .update(consentRequest)
      .set({ status: "approved", candidateUserId: ctx.user.id, decidedAt: now, expiresAt })
      .where(eq(consentRequest.id, req.id));

    for (const o of ownedOffers) {
      await tx.insert(consentGrant).values({
        consentRequestId: req.id,
        offerId: o.id,
        fields,
        expiresAt,
      });
    }

    await appendAuditEntry(
      {
        actorUserId: ctx.user.id,
        actorRole: "candidate",
        action: "consent.granted",
        entityType: "consent_request",
        entityId: req.id,
        payload: { offerCount: ownedOffers.length, fields, days },
      },
      tx,
    );
  });

  revalidatePath("/candidate");
  revalidatePath("/hr/checks");
  return { ok: true, data: null };
}

/** Finds a pending request addressed to the caller by user id or by one of their verified emails. */
async function findPendingRequestForCaller(
  ctx: SessionContext,
  requestId: string,
): Promise<ConsentRequestRow | null> {
  const db = getDb();
  const candidateEmails = await db
    .select({ email: userEmail.email })
    .from(userEmail)
    .where(eq(userEmail.userId, ctx.user.id));

  const [req] = await db.select().from(consentRequest).where(eq(consentRequest.id, requestId)).limit(1);
  if (!req || req.status !== "pending") {
    return null;
  }
  const addressedToCaller =
    req.candidateUserId === ctx.user.id || candidateEmails.some((e) => e.email === req.candidateEmail);
  return addressedToCaller ? req : null;
}

/** Approves (for chosen offers, fields, and expiry) or declines a consent request. */
export async function respondConsentRequestAction(formData: FormData): Promise<ActionResult<null>> {
  const ctx = await getSessionContext();
  if (!ctx || ctx.user.kind !== "candidate") {
    return { ok: false, error: { code: "FORBIDDEN", message: "Candidate login required." } };
  }

  const requestId = String(formData.get("requestId") ?? "");
  const decision = String(formData.get("decision") ?? "");
  if (!requestId || (decision !== "approved" && decision !== "declined")) {
    return { ok: false, error: { code: "VALIDATION_ERROR", message: "Invalid response." } };
  }

  const req = await findPendingRequestForCaller(ctx, requestId);
  if (!req) {
    return { ok: false, error: { code: "NOT_FOUND", message: "Pending request not found." } };
  }

  return decision === "declined" ? declineRequest(ctx, req) : approveRequest(ctx, req, formData);
}

/** Revokes an approved consent request and all its grants immediately. */
export async function revokeConsentAction(formData: FormData): Promise<ActionResult<null>> {
  const ctx = await getSessionContext();
  if (!ctx || ctx.user.kind !== "candidate") {
    return { ok: false, error: { code: "FORBIDDEN", message: "Candidate login required." } };
  }

  const requestId = String(formData.get("requestId") ?? "");
  const db = getDb();
  const [req] = await db
    .select()
    .from(consentRequest)
    .where(and(eq(consentRequest.id, requestId), eq(consentRequest.candidateUserId, ctx.user.id)))
    .limit(1);
  if (!req) {
    return { ok: false, error: { code: "NOT_FOUND", message: "Consent request not found." } };
  }

  const now = new Date();
  await db.transaction(async (tx) => {
    await tx.update(consentRequest).set({ status: "revoked" }).where(eq(consentRequest.id, req.id));
    await tx
      .update(consentGrant)
      .set({ revokedAt: now })
      .where(eq(consentGrant.consentRequestId, req.id));

    await appendAuditEntry(
      {
        actorUserId: ctx.user.id,
        actorRole: "candidate",
        action: "consent.revoked",
        entityType: "consent_request",
        entityId: req.id,
        payload: {},
      },
      tx,
    );
  });

  revalidatePath("/candidate");
  revalidatePath("/hr/checks");
  return { ok: true, data: null };
}
