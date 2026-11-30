"use server";

import { and, eq, inArray } from "drizzle-orm";
import { revalidatePath } from "next/cache";
import { z } from "zod";
import { UNDO_WINDOW_MAX, UNDO_WINDOW_MIN } from "@/lib/constants";
import { appendAuditEntry } from "@/server/audit/append-audit-entry";
import { requirePlatformAdmin, type ActionResult } from "@/server/auth/guards";
import { getDb } from "@/server/db";
import { notification, organization, orgChangeRequest } from "@/server/db/schema";
import { storeEncryptedDocument } from "@/server/documents/store";
import { applyApprovedChange, currentValueForField } from "@/server/org/change-request";
import { requireOrgPermission } from "@/server/org/require-org-permission";

const freeFieldsSchema = z
  .object({
    displayName: z.string().trim().min(2).max(200),
    address: z.string().trim().max(400),
    phone: z.string().trim().max(30),
    description: z.string().trim().max(1000),
    undoWindowMinutes: z.coerce.number().int().min(UNDO_WINDOW_MIN).max(UNDO_WINDOW_MAX),
  })
  .strict();

const changeRequestSchema = z
  .object({
    field: z.enum(["legal_name", "registration_id", "primary_domain", "extra_domain"]),
    newValue: z.string().trim().min(2).max(200),
    reason: z.string().trim().min(5, "Explain why this change is needed.").max(500),
  })
  .strict();

function optionalText(formData: FormData, key: string): FormDataEntryValue {
  return formData.get(key) ?? "";
}

/** Updates free organization settings (display name, address, phone, description, undo window). */
export async function updateOrgFreeFieldsAction(
  _prev: ActionResult<{ message: string }> | null,
  formData: FormData,
): Promise<ActionResult<{ message: string }>> {
  const access = await requireOrgPermission("manage_org");
  if (!access.ok) {
    return access;
  }
  const { ctx, org } = access.data;

  const parsed = freeFieldsSchema.safeParse({
    displayName: formData.get("displayName"),
    address: optionalText(formData, "address"),
    phone: optionalText(formData, "phone"),
    description: optionalText(formData, "description"),
    undoWindowMinutes: formData.get("undoWindowMinutes"),
  });
  if (!parsed.success) {
    return {
      ok: false,
      error: {
        code: "VALIDATION_ERROR",
        message: parsed.error.issues[0]?.message ?? "Check organization settings.",
      },
    };
  }

  await getDb()
    .update(organization)
    .set({
      displayName: parsed.data.displayName,
      address: parsed.data.address || null,
      phone: parsed.data.phone || null,
      description: parsed.data.description || null,
      undoWindowMinutes: parsed.data.undoWindowMinutes,
    })
    .where(eq(organization.id, org.id));

  await appendAuditEntry({
    actorUserId: ctx.user.id,
    actorRole: ctx.membership?.role ?? "admin",
    action: "org.settings_updated",
    entityType: "organization",
    entityId: org.id,
    payload: { undoWindowMinutes: parsed.data.undoWindowMinutes },
  });

  revalidatePath("/org/settings");
  return { ok: true, data: { message: "Organization settings saved." } };
}

/** Submits a change request for a locked organization field with required reason and proof document. */
export async function requestOrgChangeAction(
  _prev: ActionResult<{ message: string }> | null,
  formData: FormData,
): Promise<ActionResult<{ message: string }>> {
  const access = await requireOrgPermission("manage_org");
  if (!access.ok) {
    return access;
  }
  const { ctx, org } = access.data;

  const parsed = changeRequestSchema.safeParse({
    field: formData.get("field"),
    newValue: formData.get("newValue"),
    reason: formData.get("reason"),
  });
  if (!parsed.success) {
    return {
      ok: false,
      error: {
        code: "VALIDATION_ERROR",
        message: parsed.error.issues[0]?.message ?? "Check change request fields.",
      },
    };
  }

  const file = formData.get("proofFile");
  if (!(file instanceof File) || file.size === 0) {
    return {
      ok: false,
      error: { code: "MISSING_PROOF", message: "Upload a proof document (PDF, PNG, or JPEG)." },
    };
  }

  const stored = await storeEncryptedDocument({
    file,
    kind: "change_proof",
    ownerUserId: ctx.user.id,
    orgId: org.id,
  });
  if (!stored.ok) {
    return { ok: false, error: { code: "INVALID_FILE", message: stored.message } };
  }

  const db = getDb();
  const [orgRow] = await db
    .select()
    .from(organization)
    .where(eq(organization.id, org.id))
    .limit(1);

  const [created] = await db
    .insert(orgChangeRequest)
    .values({
      orgId: org.id,
      field: parsed.data.field,
      oldValue: currentValueForField(parsed.data.field, orgRow),
      newValue: parsed.data.newValue,
      reason: parsed.data.reason,
      proofDocumentId: stored.documentId,
      status: "pending",
      requestedBy: ctx.user.id,
    })
    .returning({ id: orgChangeRequest.id });

  await appendAuditEntry({
    actorUserId: ctx.user.id,
    actorRole: ctx.membership?.role ?? "admin",
    action: "org.change_requested",
    entityType: "org_change_request",
    entityId: created.id,
    payload: { orgId: org.id, field: parsed.data.field },
  });

  revalidatePath("/org/settings");
  return {
    ok: true,
    data: { message: "Change request submitted. Existing values stay active until approved." },
  };
}

/** Cancels a pending organization change request. */
export async function cancelOrgChangeAction(formData: FormData): Promise<ActionResult<null>> {
  const access = await requireOrgPermission("manage_org");
  if (!access.ok) {
    return access;
  }

  await getDb()
    .update(orgChangeRequest)
    .set({ status: "cancelled" })
    .where(
      and(
        eq(orgChangeRequest.id, String(formData.get("requestId") ?? "")),
        eq(orgChangeRequest.orgId, access.data.org.id),
        inArray(orgChangeRequest.status, ["pending", "needs_info"]),
      ),
    );

  revalidatePath("/org/settings");
  return { ok: true, data: null };
}

/** Approves or rejects a locked-field organization change request (platform_admin only). */
export async function decideOrgChangeAction(formData: FormData): Promise<ActionResult<null>> {
  const adminRes = await requirePlatformAdmin();
  if (!adminRes.ok) {
    return adminRes;
  }
  const admin = adminRes.data;

  const requestId = String(formData.get("requestId") ?? "");
  const decision = String(formData.get("decision") ?? "");
  const reason = String(formData.get("reason") ?? "").trim();
  if (!requestId || (decision !== "approved" && decision !== "rejected")) {
    return { ok: false, error: { code: "VALIDATION_ERROR", message: "Invalid decision." } };
  }

  const db = getDb();
  const [req] = await db
    .select()
    .from(orgChangeRequest)
    .where(eq(orgChangeRequest.id, requestId))
    .limit(1);
  if (!req || (req.status !== "pending" && req.status !== "needs_info")) {
    return { ok: false, error: { code: "NOT_FOUND", message: "Pending change request not found." } };
  }

  const now = new Date();
  await db.transaction(async (tx) => {
    await tx
      .update(orgChangeRequest)
      .set({
        status: decision,
        reviewerId: admin.user.id,
        decisionReason: reason || null,
        decidedAt: now,
      })
      .where(eq(orgChangeRequest.id, req.id));

    if (decision === "approved") {
      await applyApprovedChange(tx, req, now);
    }

    await tx.insert(notification).values({
      userId: req.requestedBy,
      type: `org.change_${decision}`,
      title: `Organization change request ${decision}`,
      body: reason || `${req.field} change was ${decision}.`,
      href: "/org/settings",
    });

    await appendAuditEntry(
      {
        actorUserId: admin.user.id,
        actorRole: "platform_admin",
        action: "org.field_changed",
        entityType: "org_change_request",
        entityId: req.id,
        payload: { orgId: req.orgId, field: req.field, decision },
      },
      tx,
    );
  });

  revalidatePath("/admin");
  return { ok: true, data: null };
}
