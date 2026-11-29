"use server";

import { createHash, randomBytes } from "node:crypto";
import { and, eq, inArray, isNull } from "drizzle-orm";
import { revalidatePath } from "next/cache";
import { z } from "zod";
import { CONSENT_DEFAULT_DAYS, CONSENT_MAX_DAYS } from "@/lib/constants";
import { CONSENT_FIELDS, type ConsentField } from "@/lib/consent/fields";
import { getEnv } from "@/lib/env";
import { isSanctionRestrictive } from "@/lib/permissions";
import { appendAuditEntry } from "@/server/audit/append-audit-entry";
import {
  getSessionContext,
  requirePermission,
  type ActionResult,
} from "@/server/auth/guards";
import { getDb } from "@/server/db";
import {
  consentGrant,
  consentRequest,
  notification,
  offer,
  shareLink,
  userEmail,
} from "@/server/db/schema";
import { sendEmail } from "@/server/email/mailer";
import { checkRateLimit } from "@/server/rate-limit";

const requestConsentSchema = z
  .object({
    candidateEmail: z.string().trim().email().max(254),
    purpose: z.string().trim().min(3, "Enter a purpose.").max(200),
    fields: z.array(z.enum(CONSENT_FIELDS)).min(1, "Select at least one field."),
  })
  .strict();

function sha256Hex(value: string): string {
  return createHash("sha256").update(value, "utf8").digest("hex");
}

/** Sends a consent request to a candidate email. Always returns "Request sent" to protect privacy. */
export async function requestConsentAction(
  _prev: ActionResult<{ message: string }> | null,
  formData: FormData,
): Promise<ActionResult<{ message: string }>> {
  const permRes = await requirePermission("check_candidates");
  if (!permRes.ok) {
    return permRes;
  }
  const ctx = permRes.data;
  const org = ctx.organization;
  const mem = ctx.membership;
  if (!org || !mem) {
    return { ok: false, error: { code: "NO_ORG", message: "No organization." } };
  }

  const rl = await checkRateLimit("consentRequest", org.id);
  if (!rl.allowed) {
    return {
      ok: false,
      error: { code: "RATE_LIMITED", message: "Too many consent requests. Wait a few minutes." },
    };
  }

  const requestedFields = formData
    .getAll("fields")
    .map(String)
    .filter((f): f is ConsentField => CONSENT_FIELDS.includes(f as ConsentField));

  const parsed = requestConsentSchema.safeParse({
    candidateEmail: formData.get("candidateEmail"),
    purpose: formData.get("purpose"),
    fields: requestedFields,
  });

  if (!parsed.success) {
    return {
      ok: false,
      error: {
        code: "VALIDATION_ERROR",
        message: parsed.error.issues[0]?.message ?? "Check candidate email, fields, and purpose.",
      },
    };
  }

  const email = parsed.data.candidateEmail.toLowerCase();
  const db = getDb();
  const [linkedEmail] = await db
    .select({ userId: userEmail.userId })
    .from(userEmail)
    .where(eq(userEmail.email, email))
    .limit(1);

  const expiresAt = new Date(Date.now() + CONSENT_DEFAULT_DAYS * 24 * 60 * 60_000);
  const [req] = await db
    .insert(consentRequest)
    .values({
      requesterMembershipId: mem.id,
      requesterOrgId: org.id,
      candidateEmail: email,
      candidateUserId: linkedEmail?.userId ?? null,
      requestedFields: parsed.data.fields,
      purpose: parsed.data.purpose,
      status: "pending",
      expiresAt,
    })
    .returning({ id: consentRequest.id });

  if (linkedEmail?.userId) {
    await db.insert(notification).values({
      userId: linkedEmail.userId,
      type: "consent.requested",
      title: `${org.displayName} asked to view offer details`,
      body: `Purpose: ${parsed.data.purpose}`,
      href: "/candidate?tab=requests",
    });
  }

  if (!email.endsWith(".example")) {
    const env = getEnv();
    await sendEmail({
      to: email,
      subject: `${org.displayName} requested access on Offerprint`,
      text: `${org.displayName} requested to view selected offer details on Offerprint. Log in to review or decline: ${env.APP_URL.replace(/\/$/, "")}/login`,
    }).catch(() => undefined);
  }

  await appendAuditEntry({
    actorUserId: ctx.user.id,
    actorRole: mem.role,
    action: "consent.requested",
    entityType: "consent_request",
    entityId: req.id,
    payload: { orgId: org.id, fields: parsed.data.fields },
  });

  revalidatePath("/hr/checks");
  return { ok: true, data: { message: "Request sent." } };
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

  const db = getDb();
  const candidateEmails = await db
    .select({ email: userEmail.email })
    .from(userEmail)
    .where(eq(userEmail.userId, ctx.user.id));
  const emailList = candidateEmails.map((e) => e.email);

  const [req] = await db
    .select()
    .from(consentRequest)
    .where(eq(consentRequest.id, requestId))
    .limit(1);

  if (
    !req ||
    (req.candidateUserId !== ctx.user.id && !emailList.includes(req.candidateEmail)) ||
    req.status !== "pending"
  ) {
    return { ok: false, error: { code: "NOT_FOUND", message: "Pending request not found." } };
  }

  const now = new Date();
  if (decision === "declined") {
    await db
      .update(consentRequest)
      .set({ status: "declined", candidateUserId: ctx.user.id, decidedAt: now })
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

  const offerIds = formData.getAll("offerIds").map(String).filter(Boolean);
  const fields = formData
    .getAll("fields")
    .map(String)
    .filter((f): f is ConsentField => CONSENT_FIELDS.includes(f as ConsentField));
  const daysRaw = Number(formData.get("days") ?? CONSENT_DEFAULT_DAYS);
  const days = Math.min(CONSENT_MAX_DAYS, Math.max(1, Number.isFinite(daysRaw) ? daysRaw : CONSENT_DEFAULT_DAYS));

  if (offerIds.length === 0 || fields.length === 0) {
    return {
      ok: false,
      error: { code: "VALIDATION_ERROR", message: "Select at least one offer and one field." },
    };
  }

  const ownedOffers = await db
    .select({ id: offer.id })
    .from(offer)
    .where(
      and(
        eq(offer.candidateUserId, ctx.user.id),
        inArray(offer.id, offerIds),
        isNull(offer.deletedAt),
      ),
    );

  if (ownedOffers.length === 0) {
    return { ok: false, error: { code: "NOT_FOUND", message: "No matching offers selected." } };
  }

  const expiresAt = new Date(Date.now() + days * 24 * 60 * 60_000);

  await db.transaction(async (tx) => {
    await tx
      .update(consentRequest)
      .set({
        status: "approved",
        candidateUserId: ctx.user.id,
        decidedAt: now,
        expiresAt,
      })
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
    await tx
      .update(consentRequest)
      .set({ status: "revoked" })
      .where(eq(consentRequest.id, req.id));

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

/** Creates a revocable, staff-only share link with hashed token storage. */
export async function createShareLinkAction(
  _prev: ActionResult<{ shareUrl: string }> | null,
  formData: FormData,
): Promise<ActionResult<{ shareUrl: string }>> {
  const ctx = await getSessionContext();
  if (!ctx || ctx.user.kind !== "candidate") {
    return { ok: false, error: { code: "FORBIDDEN", message: "Candidate login required." } };
  }
  if (ctx.sanctions.some((s) => isSanctionRestrictive(s))) {
    return {
      ok: false,
      error: { code: "SANCTIONED", message: "Sharing is restricted on your account." },
    };
  }

  const offerId = String(formData.get("offerId") ?? "");
  const fields = formData
    .getAll("fields")
    .map(String)
    .filter((f): f is ConsentField => CONSENT_FIELDS.includes(f as ConsentField));
  const daysRaw = Number(formData.get("days") ?? CONSENT_DEFAULT_DAYS);
  const days = Math.min(CONSENT_MAX_DAYS, Math.max(1, Number.isFinite(daysRaw) ? daysRaw : CONSENT_DEFAULT_DAYS));

  if (!offerId || fields.length === 0) {
    return {
      ok: false,
      error: { code: "VALIDATION_ERROR", message: "Pick an offer and at least one field." },
    };
  }

  const db = getDb();
  const [owned] = await db
    .select({ id: offer.id })
    .from(offer)
    .where(and(eq(offer.id, offerId), eq(offer.candidateUserId, ctx.user.id), isNull(offer.deletedAt)))
    .limit(1);

  if (!owned) {
    return { ok: false, error: { code: "NOT_FOUND", message: "Offer not found." } };
  }

  const token = randomBytes(24).toString("base64url");
  const tokenHash = sha256Hex(token);
  const expiresAt = new Date(Date.now() + days * 24 * 60 * 60_000);

  const [created] = await db
    .insert(shareLink)
    .values({
      offerId: owned.id,
      candidateUserId: ctx.user.id,
      tokenHash,
      fields,
      expiresAt,
    })
    .returning({ id: shareLink.id });

  await appendAuditEntry({
    actorUserId: ctx.user.id,
    actorRole: "candidate",
    action: "share_link.created",
    entityType: "share_link",
    entityId: created.id,
    payload: { offerId: owned.id, fields, days },
  });

  const env = getEnv();
  const shareUrl = `${env.APP_URL.replace(/\/$/, "")}/share/${token}`;
  revalidatePath("/candidate");
  return { ok: true, data: { shareUrl } };
}

/** Revokes a candidate share link immediately. */
export async function revokeShareLinkAction(formData: FormData): Promise<ActionResult<null>> {
  const ctx = await getSessionContext();
  if (!ctx || ctx.user.kind !== "candidate") {
    return { ok: false, error: { code: "FORBIDDEN", message: "Candidate login required." } };
  }

  const linkId = String(formData.get("linkId") ?? "");
  const db = getDb();
  await db
    .update(shareLink)
    .set({ revokedAt: new Date() })
    .where(and(eq(shareLink.id, linkId), eq(shareLink.candidateUserId, ctx.user.id)));

  revalidatePath("/candidate");
  return { ok: true, data: null };
}
