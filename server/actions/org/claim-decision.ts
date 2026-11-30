"use server";

import { eq } from "drizzle-orm";
import { revalidatePath } from "next/cache";
import { z } from "zod";
import { requirePlatformAdmin, type ActionResult } from "@/server/auth/guards";
import { getDb, type AppDb } from "@/server/db";
import { organization, orgClaim } from "@/server/db/schema";
import { approveClaimInTransaction } from "@/server/org/claim-approval";
import { emailClaimApproved, recordNonApproval } from "@/server/org/claim-review";

const decideClaimSchema = z
  .object({
    claimId: z.string().uuid(),
    decision: z.enum(["approved", "rejected", "needs_info"]),
    reason: z.string().trim().max(500).optional(),
  })
  .strict();

async function loadOpenClaim(
  db: AppDb,
  claimId: string,
): Promise<
  ActionResult<{ claim: typeof orgClaim.$inferSelect; org: typeof organization.$inferSelect }>
> {
  const [claim] = await db.select().from(orgClaim).where(eq(orgClaim.id, claimId)).limit(1);
  if (!claim) {
    return { ok: false, error: { code: "NOT_FOUND", message: "Claim not found." } };
  }
  if (claim.status === "approved" || claim.status === "rejected" || claim.status === "expired") {
    return { ok: false, error: { code: "ALREADY_DECIDED", message: "Claim is already closed." } };
  }
  const [org] = await db
    .select()
    .from(organization)
    .where(eq(organization.id, claim.orgId))
    .limit(1);
  if (!org) {
    return { ok: false, error: { code: "NOT_FOUND", message: "Organization not found." } };
  }
  return { ok: true, data: { claim, org } };
}

/** Approves, rejects, or requests more info on an organization claim (platform_admin only). */
export async function decideClaimAction(
  _prev: ActionResult<{ message: string }> | null,
  formData: FormData,
): Promise<ActionResult<{ message: string }>> {
  const adminRes = await requirePlatformAdmin();
  if (!adminRes.ok) {
    return adminRes;
  }
  const admin = adminRes.data;

  const parsed = decideClaimSchema.safeParse({
    claimId: formData.get("claimId"),
    decision: formData.get("decision"),
    reason: formData.get("reason") || undefined,
  });
  if (!parsed.success) {
    return {
      ok: false,
      error: { code: "VALIDATION_ERROR", message: "Invalid claim decision." },
    };
  }
  const { claimId, decision, reason } = parsed.data;

  if ((decision === "rejected" || decision === "needs_info") && !reason) {
    return {
      ok: false,
      error: {
        code: "REASON_REQUIRED",
        message: "Enter a reason when rejecting or asking for more info.",
        field: "reason",
      },
    };
  }

  const db = getDb();
  const open = await loadOpenClaim(db, claimId);
  if (!open.ok) {
    return open;
  }
  const { claim, org } = open.data;

  const now = new Date();
  if (decision === "approved") {
    await db.transaction((tx) =>
      approveClaimInTransaction(tx, { claim, org, adminUserId: admin.user.id, reason, now }),
    );
    await emailClaimApproved(db, claim, org);
    revalidatePath("/admin");
    return { ok: true, data: { message: "Claim approved." } };
  }

  await recordNonApproval(db, { claim, org, decision, reason, adminUserId: admin.user.id, now });
  revalidatePath("/admin");
  return {
    ok: true,
    data: { message: decision === "needs_info" ? "Requested more information." : "Claim rejected." },
  };
}
