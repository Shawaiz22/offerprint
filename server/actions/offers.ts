"use server";

import { Client } from "@upstash/qstash";
import { and, eq, inArray, isNull } from "drizzle-orm";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { z } from "zod";
import { validateUploadedFile } from "@/lib/documents/validate-file";
import { getEnv } from "@/lib/env";
import {
  canCandidateChangeOfferStatus,
  canCompanyChangeOfferStatus,
  type OfferStatus,
  type VerificationStatus,
} from "@/lib/offers/status-rules";
import { validateOfferBatchCsv } from "@/lib/offers/validate-batch";
import { appendAuditEntry } from "@/server/audit/append-audit-entry";
import {
  getSessionContext,
  requirePermission,
  type ActionResult,
} from "@/server/auth/guards";
import { getDb } from "@/server/db";
import {
  dispute,
  membership,
  notification,
  offer,
  offerBatch,
  organization,
  userEmail,
} from "@/server/db/schema";
import { sendEmail } from "@/server/email/mailer";
import { createIssuedOfferRow } from "@/server/offers/create-issued-offer";
import { processDueBatches } from "@/server/offers/process-batches";

const singleOfferSchema = z
  .object({
    candidateName: z.string().trim().min(2).max(120),
    candidateEmail: z.string().trim().email().max(254),
    role: z.string().trim().min(2).max(120),
    location: z.string().trim().max(120).optional(),
    annualCtc: z.coerce.number().int().positive().max(1_000_000_000),
    annualFixed: z.coerce.number().int().nonnegative().max(1_000_000_000),
    annualVariable: z.coerce.number().int().nonnegative().max(1_000_000_000).default(0),
    offerDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
    joiningDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional().or(z.literal("")),
    expiresOn: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional().or(z.literal("")),
  })
  .strict();

async function scheduleQstashBatchSend(batchId: string, delaySeconds: number): Promise<string | null> {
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

/** Issues a single offer inside a scheduled batch with the org's configured undo window. */
export async function issueSingleOfferAction(
  _prev: ActionResult<{ batchId: string }> | null,
  formData: FormData,
): Promise<ActionResult<{ batchId: string }>> {
  const permRes = await requirePermission("issue_offers");
  if (!permRes.ok) {
    return permRes;
  }
  const ctx = permRes.data;
  const org = ctx.organization;
  const mem = ctx.membership;
  if (!org || !mem) {
    return { ok: false, error: { code: "NO_ORG", message: "No active organization." } };
  }

  const parsed = singleOfferSchema.safeParse({
    candidateName: formData.get("candidateName"),
    candidateEmail: formData.get("candidateEmail"),
    role: formData.get("role"),
    location: formData.get("location") || undefined,
    annualCtc: formData.get("annualCtc"),
    annualFixed: formData.get("annualFixed"),
    annualVariable: formData.get("annualVariable") || 0,
    offerDate: formData.get("offerDate"),
    joiningDate: formData.get("joiningDate") || "",
    expiresOn: formData.get("expiresOn") || "",
  });

  if (!parsed.success) {
    return {
      ok: false,
      error: {
        code: "VALIDATION_ERROR",
        message: parsed.error.issues[0]?.message ?? "Check all offer fields.",
      },
    };
  }

  let attachedPdfBuffer: Buffer | null = null;
  const pdfFile = formData.get("letterPdf");
  if (pdfFile instanceof File && pdfFile.size > 0) {
    const buf = Buffer.from(await pdfFile.arrayBuffer());
    const valid = validateUploadedFile(buf);
    if (!valid.ok || valid.mime !== "application/pdf") {
      return {
        ok: false,
        error: { code: "INVALID_PDF", message: "Attached letter must be a PDF under 2 MB." },
      };
    }
    attachedPdfBuffer = buf;
  }

  const sendAfter = new Date(Date.now() + org.undoWindowMinutes * 60_000);
  const db = getDb();

  const { batchId, offerId } = await db.transaction(async (tx) => {
    const [batch] = await tx
      .insert(offerBatch)
      .values({
        orgId: org.id,
        createdBy: mem.id,
        rowCount: 1,
        status: "scheduled",
        sendAfter,
      })
      .returning({ id: offerBatch.id });

    const createdOffer = await createIssuedOfferRow(tx, {
      orgId: org.id,
      issuerDomain: org.primaryDomain,
      issuerName: org.displayName,
      batchId: batch.id,
      issuedByMembershipId: mem.id,
      candidateName: parsed.data.candidateName,
      candidateEmail: parsed.data.candidateEmail,
      role: parsed.data.role,
      location: parsed.data.location ?? null,
      annualCtc: parsed.data.annualCtc,
      annualFixed: parsed.data.annualFixed,
      annualVariable: parsed.data.annualVariable,
      offerDate: parsed.data.offerDate,
      joiningDate: parsed.data.joiningDate || null,
      expiresOn: parsed.data.expiresOn || null,
      sendAfter,
      attachedPdfBuffer,
    });

    await appendAuditEntry(
      {
        actorUserId: ctx.user.id,
        actorRole: mem.role,
        action: "offer.issued",
        entityType: "offer",
        entityId: createdOffer.id,
        payload: { orgId: org.id, batchId: batch.id },
      },
      tx,
    );

    return { batchId: batch.id, offerId: createdOffer.id };
  });

  const qstashMessageId = await scheduleQstashBatchSend(batchId, org.undoWindowMinutes * 60);
  if (qstashMessageId) {
    await db.update(offerBatch).set({ qstashMessageId }).where(eq(offerBatch.id, batchId));
  }

  void offerId;
  redirect(`/hr/batches/${batchId}`);
}

/** Issues a validated CSV bulk batch inside a scheduled undo window. */
export async function issueBulkBatchAction(
  _prev: ActionResult<{ batchId: string }> | null,
  formData: FormData,
): Promise<ActionResult<{ batchId: string }>> {
  const permRes = await requirePermission("issue_offers");
  if (!permRes.ok) {
    return permRes;
  }
  const ctx = permRes.data;
  const org = ctx.organization;
  const mem = ctx.membership;
  if (!org || !mem) {
    return { ok: false, error: { code: "NO_ORG", message: "No active organization." } };
  }

  const csvText = String(formData.get("csvText") ?? "");
  const validation = validateOfferBatchCsv(csvText);
  if (validation.blockingError) {
    return { ok: false, error: { code: "INVALID_CSV", message: validation.blockingError } };
  }
  if (validation.rows.some((r) => r.hasBlockingError)) {
    return {
      ok: false,
      error: {
        code: "CSV_ROW_ERRORS",
        message: "Fix all blocking row errors before issuing the batch.",
      },
    };
  }

  const checkedRows = new Set(formData.getAll("checkedRow").map(String));
  const uncheckedFlagged = validation.rows.filter(
    (r) => r.flags.length > 0 && !checkedRows.has(String(r.rowNumber)),
  );
  if (uncheckedFlagged.length > 0) {
    return {
      ok: false,
      error: {
        code: "UNCHECKED_FLAGS",
        message: "Tick \"I've checked this\" on every flagged row before issuing.",
      },
    };
  }

  const sendAfter = new Date(Date.now() + org.undoWindowMinutes * 60_000);
  const db = getDb();

  const batchId = await db.transaction(async (tx) => {
    const [batch] = await tx
      .insert(offerBatch)
      .values({
        orgId: org.id,
        createdBy: mem.id,
        rowCount: validation.rows.length,
        status: "scheduled",
        sendAfter,
      })
      .returning({ id: offerBatch.id });

    for (const row of validation.rows) {
      await createIssuedOfferRow(tx, {
        orgId: org.id,
        issuerDomain: org.primaryDomain,
        issuerName: org.displayName,
        batchId: batch.id,
        issuedByMembershipId: mem.id,
        candidateName: row.candidateName,
        candidateEmail: row.candidateEmail,
        role: row.role,
        location: row.location || null,
        annualCtc: row.annualCtc,
        annualFixed: row.annualFixed,
        annualVariable: row.annualVariable,
        offerDate: row.offerDate,
        joiningDate: row.joiningDate,
        expiresOn: row.expiresOn,
        sendAfter,
      });
    }

    await appendAuditEntry(
      {
        actorUserId: ctx.user.id,
        actorRole: mem.role,
        action: "offer_batch.scheduled",
        entityType: "offer_batch",
        entityId: batch.id,
        payload: { orgId: org.id, count: validation.rows.length },
      },
      tx,
    );

    return batch.id;
  });

  const qstashMessageId = await scheduleQstashBatchSend(batchId, org.undoWindowMinutes * 60);
  if (qstashMessageId) {
    await db.update(offerBatch).set({ qstashMessageId }).where(eq(offerBatch.id, batchId));
  }

  redirect(`/hr/batches/${batchId}`);
}

/** Undoes a scheduled batch before it is sent, soft-deleting its offers. */
export async function undoBatchAction(formData: FormData): Promise<ActionResult<null>> {
  const permRes = await requirePermission("issue_offers");
  if (!permRes.ok) {
    return permRes;
  }
  const ctx = permRes.data;
  const org = ctx.organization;
  if (!org) {
    return { ok: false, error: { code: "NO_ORG", message: "No organization." } };
  }

  const batchId = String(formData.get("batchId") ?? "");
  const db = getDb();
  const [batch] = await db
    .select()
    .from(offerBatch)
    .where(and(eq(offerBatch.id, batchId), eq(offerBatch.orgId, org.id)))
    .limit(1);

  if (!batch || batch.status !== "scheduled") {
    return {
      ok: false,
      error: { code: "CANNOT_UNDO", message: "This batch has already been sent or undone." },
    };
  }

  const now = new Date();
  await db.transaction(async (tx) => {
    await tx
      .update(offerBatch)
      .set({ status: "undone" })
      .where(and(eq(offerBatch.id, batch.id), eq(offerBatch.status, "scheduled")));

    await tx
      .update(offer)
      .set({ deletedAt: now })
      .where(and(eq(offer.batchId, batch.id), isNull(offer.deletedAt)));

    await appendAuditEntry(
      {
        actorUserId: ctx.user.id,
        actorRole: ctx.membership?.role ?? "member",
        action: "offer_batch.undone",
        entityType: "offer_batch",
        entityId: batch.id,
        payload: { orgId: org.id },
      },
      tx,
    );
  });

  revalidatePath(`/hr/batches/${batch.id}`);
  revalidatePath("/hr");
  return { ok: true, data: null };
}

/** Sends a scheduled batch immediately instead of waiting for the undo window. */
export async function sendBatchNowAction(formData: FormData): Promise<ActionResult<null>> {
  const permRes = await requirePermission("issue_offers");
  if (!permRes.ok) {
    return permRes;
  }
  const org = permRes.data.organization;
  if (!org) {
    return { ok: false, error: { code: "NO_ORG", message: "No organization." } };
  }

  const batchId = String(formData.get("batchId") ?? "");
  const db = getDb();
  await db
    .update(offerBatch)
    .set({ sendAfter: new Date() })
    .where(
      and(
        eq(offerBatch.id, batchId),
        eq(offerBatch.orgId, org.id),
        eq(offerBatch.status, "scheduled"),
      ),
    );

  await processDueBatches();
  revalidatePath(`/hr/batches/${batchId}`);
  revalidatePath("/hr");
  return { ok: true, data: null };
}

/** Allows a candidate to respond to an offer (Accepted, Declined, or confirm Joined). */
export async function candidateOfferStatusAction(formData: FormData): Promise<ActionResult<null>> {
  const ctx = await getSessionContext();
  if (!ctx || ctx.user.kind !== "candidate") {
    return { ok: false, error: { code: "FORBIDDEN", message: "Candidate login required." } };
  }

  const offerId = String(formData.get("offerId") ?? "");
  const actionType = String(formData.get("actionType") ?? "");
  const db = getDb();

  const [row] = await db
    .select()
    .from(offer)
    .where(and(eq(offer.id, offerId), eq(offer.candidateUserId, ctx.user.id), isNull(offer.deletedAt)))
    .limit(1);

  if (!row) {
    return { ok: false, error: { code: "NOT_FOUND", message: "Offer not found." } };
  }

  if (actionType === "confirm_joined") {
    if (row.offerStatus !== "Joined") {
      return { ok: false, error: { code: "INVALID_STATE", message: "Offer is not marked Joined." } };
    }
    await db
      .update(offer)
      .set({ joinedConfirmedAt: new Date() })
      .where(eq(offer.id, row.id));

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

  await db.update(offer).set({ offerStatus: actionType }).where(eq(offer.id, row.id));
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

/** Allows a candidate to flag an offer as Not me or Details look wrong. */
export async function candidateOfferFlagAction(formData: FormData): Promise<ActionResult<null>> {
  const ctx = await getSessionContext();
  if (!ctx || ctx.user.kind !== "candidate") {
    return { ok: false, error: { code: "FORBIDDEN", message: "Candidate login required." } };
  }

  const offerId = String(formData.get("offerId") ?? "");
  const flag = String(formData.get("flag") ?? "");
  const note = String(formData.get("note") ?? "").trim().slice(0, 500);

  if (flag !== "not_me" && flag !== "details_wrong") {
    return { ok: false, error: { code: "VALIDATION_ERROR", message: "Invalid flag." } };
  }

  const db = getDb();
  const [row] = await db
    .select()
    .from(offer)
    .where(and(eq(offer.id, offerId), eq(offer.candidateUserId, ctx.user.id), isNull(offer.deletedAt)))
    .limit(1);

  if (!row) {
    return { ok: false, error: { code: "NOT_FOUND", message: "Offer not found." } };
  }

  await db.update(offer).set({ candidateFlag: flag }).where(eq(offer.id, row.id));

  await db.insert(dispute).values({
    offerId: row.id,
    raisedByUserId: ctx.user.id,
    kind: flag,
    text: note || (flag === "not_me" ? "Candidate reported: Not me." : "Candidate reported: Details look wrong."),
    status: "open",
  });

  if (row.orgId) {
    const orgMembers = await db
      .select({ userId: membership.userId })
      .from(membership)
      .where(and(eq(membership.orgId, row.orgId), eq(membership.status, "active")));

    for (const m of orgMembers) {
      await db.insert(notification).values({
        userId: m.userId,
        type: "offer.dispute",
        title: `Candidate flagged offer ${row.code}`,
        body: flag === "not_me" ? "Candidate reported: Not me." : "Candidate reported: Details look wrong.",
        href: `/offers/${row.id}`,
      });
    }
  }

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

/** Allows an issuer with issue_offers to withdraw an offer (with reason) or mark it Joined. */
export async function companyOfferStatusAction(formData: FormData): Promise<ActionResult<null>> {
  const permRes = await requirePermission("issue_offers");
  if (!permRes.ok) {
    return permRes;
  }
  const ctx = permRes.data;
  const org = ctx.organization;
  if (!org) {
    return { ok: false, error: { code: "NO_ORG", message: "No organization." } };
  }

  const offerId = String(formData.get("offerId") ?? "");
  const targetStatus = String(formData.get("targetStatus") ?? "");
  const reason = String(formData.get("reason") ?? "").trim().slice(0, 300);

  if (targetStatus !== "Withdrawn" && targetStatus !== "Joined") {
    return { ok: false, error: { code: "VALIDATION_ERROR", message: "Invalid status." } };
  }

  const db = getDb();
  const [row] = await db
    .select()
    .from(offer)
    .where(and(eq(offer.id, offerId), eq(offer.orgId, org.id), isNull(offer.deletedAt)))
    .limit(1);

  if (!row) {
    return { ok: false, error: { code: "NOT_FOUND", message: "Offer not found." } };
  }

  const check = canCompanyChangeOfferStatus({
    currentStatus: row.offerStatus as OfferStatus,
    targetStatus,
    reason,
  });
  if (!check.allowed) {
    return { ok: false, error: { code: "STATUS_BLOCKED", message: check.reason } };
  }

  const wasAccepted = row.offerStatus === "Accepted";

  await db
    .update(offer)
    .set({
      offerStatus: targetStatus,
      statusReason: targetStatus === "Withdrawn" ? reason : row.statusReason,
    })
    .where(eq(offer.id, row.id));

  if (row.candidateUserId) {
    await db.insert(notification).values({
      userId: row.candidateUserId,
      type: `offer.${targetStatus.toLowerCase()}`,
      title:
        targetStatus === "Withdrawn"
          ? `${org.displayName} withdrew offer ${row.code}`
          : `${org.displayName} marked offer ${row.code} as Joined`,
      body:
        targetStatus === "Withdrawn"
          ? `Reason: ${reason}`
          : "Confirm or dispute this Joined status on your offer page.",
      href: `/offers/${row.id}`,
    });
  }

  if (targetStatus === "Withdrawn" && row.candidateEmail && !row.candidateEmail.endsWith(".example")) {
    await sendEmail({
      to: row.candidateEmail,
      subject: `Update on your offer from ${org.displayName}`,
      text: `${org.displayName} updated the status of an offer on Offerprint. Log in to view details.`,
    }).catch(() => undefined);
  }

  // Notify linked institution coordinators if an Accepted offer was withdrawn
  if (targetStatus === "Withdrawn" && wasAccepted && row.candidateUserId) {
    const candidateEmails = await db
      .select({ email: userEmail.email })
      .from(userEmail)
      .where(and(eq(userEmail.userId, row.candidateUserId), eq(userEmail.kind, "college")));

    const collegeDomains = candidateEmails
      .map((e) => e.email.split("@")[1]?.toLowerCase())
      .filter((d): d is string => Boolean(d));

    if (collegeDomains.length > 0) {
      const instOrgs = await db
        .select({ id: organization.id })
        .from(organization)
        .where(
          and(
            eq(organization.type, "institution"),
            eq(organization.status, "verified"),
            inArray(organization.primaryDomain, collegeDomains),
          ),
        );

      for (const inst of instOrgs) {
        const coords = await db
          .select({ userId: membership.userId })
          .from(membership)
          .where(and(eq(membership.orgId, inst.id), eq(membership.status, "active")));
        for (const c of coords) {
          await db.insert(notification).values({
            userId: c.userId,
            type: "coordinator.offer_withdrawn",
            title: `Accepted offer withdrawn by ${org.displayName}`,
            body: `An offer that was previously Accepted was withdrawn (${reason}).`,
            href: "/coordinator",
          });
        }
      }
    }
  }

  await appendAuditEntry({
    actorUserId: ctx.user.id,
    actorRole: ctx.membership?.role ?? "member",
    action: "offer.status_changed",
    entityType: "offer",
    entityId: row.id,
    payload: { to: targetStatus },
  });

  revalidatePath(`/offers/${row.id}`);
  revalidatePath("/hr");
  return { ok: true, data: null };
}
