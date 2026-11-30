"use server";

import { redirect } from "next/navigation";
import { z } from "zod";
import { validateUploadedFile } from "@/lib/documents/validate-file";
import { validateOfferBatchCsv } from "@/lib/offers/validate-batch";
import { appendAuditEntry } from "@/server/audit/append-audit-entry";
import type { ActionResult } from "@/server/auth/guards";
import { getDb } from "@/server/db";
import { createIssuedOfferRow } from "@/server/offers/create-issued-offer";
import { requireIssuer } from "@/server/offers/issuer-context";
import { insertScheduledBatch, scheduleBatchSend } from "@/server/offers/schedule-batch";

const isoDate = z.string().regex(/^\d{4}-\d{2}-\d{2}$/);

const singleOfferSchema = z
  .object({
    candidateName: z.string().trim().min(2).max(120),
    candidateEmail: z.string().trim().email().max(254),
    role: z.string().trim().min(2).max(120),
    location: z.string().trim().max(120).optional(),
    annualCtc: z.coerce.number().int().positive().max(1_000_000_000),
    annualFixed: z.coerce.number().int().nonnegative().max(1_000_000_000),
    annualVariable: z.coerce.number().int().nonnegative().max(1_000_000_000).default(0),
    offerDate: isoDate,
    joiningDate: isoDate.optional().or(z.literal("")),
    expiresOn: isoDate.optional().or(z.literal("")),
  })
  .strict();

function parseSingleOfferForm(formData: FormData) {
  return singleOfferSchema.safeParse({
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
}

/** Reads the optional HR-attached letter; it must be a real PDF within the size limit. */
async function readAttachedPdf(formData: FormData): Promise<{ ok: true; buffer: Buffer | null } | { ok: false }> {
  const pdfFile = formData.get("letterPdf");
  if (!(pdfFile instanceof File) || pdfFile.size === 0) {
    return { ok: true, buffer: null };
  }
  const buffer = Buffer.from(await pdfFile.arrayBuffer());
  const valid = validateUploadedFile(buffer);
  if (!valid.ok || valid.mime !== "application/pdf") {
    return { ok: false };
  }
  return { ok: true, buffer };
}

/** Issues a single offer inside a scheduled batch with the org's configured undo window. */
export async function issueSingleOfferAction(
  _prev: ActionResult<{ batchId: string }> | null,
  formData: FormData,
): Promise<ActionResult<{ batchId: string }>> {
  const issuerRes = await requireIssuer();
  if (!issuerRes.ok) {
    return issuerRes;
  }
  const issuer = issuerRes.data;
  const { org, mem } = issuer;

  const parsed = parseSingleOfferForm(formData);
  if (!parsed.success) {
    return {
      ok: false,
      error: {
        code: "VALIDATION_ERROR",
        message: parsed.error.issues[0]?.message ?? "Check all offer fields.",
      },
    };
  }

  const attached = await readAttachedPdf(formData);
  if (!attached.ok) {
    return {
      ok: false,
      error: { code: "INVALID_PDF", message: "Attached letter must be a PDF under 2 MB." },
    };
  }

  const batchId = await getDb().transaction(async (tx) => {
    const batch = await insertScheduledBatch(tx, issuer, 1);
    const createdOffer = await createIssuedOfferRow(tx, {
      orgId: org.id,
      issuerDomain: org.primaryDomain,
      issuerName: org.displayName,
      batchId: batch.batchId,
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
      sendAfter: batch.sendAfter,
      attachedPdfBuffer: attached.buffer,
    });

    await appendAuditEntry(
      {
        actorUserId: issuer.userId,
        actorRole: mem.role,
        action: "offer.issued",
        entityType: "offer",
        entityId: createdOffer.id,
        payload: { orgId: org.id, batchId: batch.batchId },
      },
      tx,
    );
    return batch.batchId;
  });

  await scheduleBatchSend(batchId, org.undoWindowMinutes);
  redirect(`/hr/batches/${batchId}`);
}

/** Issues a validated CSV bulk batch inside a scheduled undo window. */
export async function issueBulkBatchAction(
  _prev: ActionResult<{ batchId: string }> | null,
  formData: FormData,
): Promise<ActionResult<{ batchId: string }>> {
  const issuerRes = await requireIssuer();
  if (!issuerRes.ok) {
    return issuerRes;
  }
  const issuer = issuerRes.data;
  const { org, mem } = issuer;

  const validation = validateOfferBatchCsv(String(formData.get("csvText") ?? ""));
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

  const batchId = await getDb().transaction(async (tx) => {
    const batch = await insertScheduledBatch(tx, issuer, validation.rows.length);

    for (const row of validation.rows) {
      await createIssuedOfferRow(tx, {
        orgId: org.id,
        issuerDomain: org.primaryDomain,
        issuerName: org.displayName,
        batchId: batch.batchId,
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
        sendAfter: batch.sendAfter,
      });
    }

    await appendAuditEntry(
      {
        actorUserId: issuer.userId,
        actorRole: mem.role,
        action: "offer_batch.scheduled",
        entityType: "offer_batch",
        entityId: batch.batchId,
        payload: { orgId: org.id, count: validation.rows.length },
      },
      tx,
    );
    return batch.batchId;
  });

  await scheduleBatchSend(batchId, org.undoWindowMinutes);
  redirect(`/hr/batches/${batchId}`);
}
