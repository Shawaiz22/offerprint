"use server";

import { and, eq, isNull } from "drizzle-orm";
import { revalidatePath } from "next/cache";
import { canCompanyChangeOfferStatus, type OfferStatus } from "@/lib/offers/status-rules";
import { appendAuditEntry } from "@/server/audit/append-audit-entry";
import type { ActionResult } from "@/server/auth/guards";
import { getDb } from "@/server/db";
import { offer } from "@/server/db/schema";
import {
  notifyAfterWithdrawal,
  notifyCandidateOfCompanyChange,
} from "@/server/offers/company-status-notifications";
import { requireIssuer } from "@/server/offers/issuer-context";

/** Allows an issuer with issue_offers to withdraw an offer (with reason) or mark it Joined. */
export async function companyOfferStatusAction(formData: FormData): Promise<ActionResult<null>> {
  const issuerRes = await requireIssuer();
  if (!issuerRes.ok) {
    return issuerRes;
  }
  const { userId, org, mem } = issuerRes.data;

  const targetStatus = String(formData.get("targetStatus") ?? "");
  const reason = String(formData.get("reason") ?? "").trim().slice(0, 300);
  if (targetStatus !== "Withdrawn" && targetStatus !== "Joined") {
    return { ok: false, error: { code: "VALIDATION_ERROR", message: "Invalid status." } };
  }

  const db = getDb();
  const [row] = await db
    .select()
    .from(offer)
    .where(
      and(
        eq(offer.id, String(formData.get("offerId") ?? "")),
        eq(offer.orgId, org.id),
        isNull(offer.deletedAt),
      ),
    )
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

  await db
    .update(offer)
    .set({
      offerStatus: targetStatus,
      statusReason: targetStatus === "Withdrawn" ? reason : row.statusReason,
    })
    .where(eq(offer.id, row.id));

  await notifyCandidateOfCompanyChange({ row, orgName: org.displayName, targetStatus, reason });

  if (targetStatus === "Withdrawn") {
    await notifyAfterWithdrawal({ row, orgName: org.displayName, reason });
  }

  await appendAuditEntry({
    actorUserId: userId,
    actorRole: mem.role,
    action: "offer.status_changed",
    entityType: "offer",
    entityId: row.id,
    payload: { to: targetStatus },
  });

  revalidatePath(`/offers/${row.id}`);
  revalidatePath("/hr");
  return { ok: true, data: null };
}
