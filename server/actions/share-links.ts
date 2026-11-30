"use server";

import { createHash, randomBytes } from "node:crypto";
import { and, eq, isNull } from "drizzle-orm";
import { revalidatePath } from "next/cache";
import { getEnv } from "@/lib/env";
import { isSanctionRestrictive } from "@/lib/permissions";
import { appendAuditEntry } from "@/server/audit/append-audit-entry";
import { getSessionContext, type ActionResult } from "@/server/auth/guards";
import { readConsentDays, readConsentFields } from "@/server/consent/form-input";
import { getDb } from "@/server/db";
import { offer, shareLink } from "@/server/db/schema";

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
  const fields = readConsentFields(formData);
  const days = readConsentDays(formData);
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
  const [created] = await db
    .insert(shareLink)
    .values({
      offerId: owned.id,
      candidateUserId: ctx.user.id,
      tokenHash: createHash("sha256").update(token, "utf8").digest("hex"),
      fields,
      expiresAt: new Date(Date.now() + days * 24 * 60 * 60_000),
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

  revalidatePath("/candidate");
  return { ok: true, data: { shareUrl: `${getEnv().APP_URL.replace(/\/$/, "")}/share/${token}` } };
}

/** Revokes a candidate share link immediately. */
export async function revokeShareLinkAction(formData: FormData): Promise<ActionResult<null>> {
  const ctx = await getSessionContext();
  if (!ctx || ctx.user.kind !== "candidate") {
    return { ok: false, error: { code: "FORBIDDEN", message: "Candidate login required." } };
  }

  const linkId = String(formData.get("linkId") ?? "");
  await getDb()
    .update(shareLink)
    .set({ revokedAt: new Date() })
    .where(and(eq(shareLink.id, linkId), eq(shareLink.candidateUserId, ctx.user.id)));

  revalidatePath("/candidate");
  return { ok: true, data: null };
}
