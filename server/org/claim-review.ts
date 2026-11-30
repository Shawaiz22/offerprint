import "server-only";
import { eq } from "drizzle-orm";
import { appendAuditEntry } from "@/server/audit/append-audit-entry";
import type { AppDb } from "@/server/db";
import { notification, organization, orgClaim, user } from "@/server/db/schema";
import { sendEmail } from "@/server/email/mailer";

type OrgRow = typeof organization.$inferSelect;
type ClaimRow = typeof orgClaim.$inferSelect;

export interface NonApprovalInput {
  claim: ClaimRow;
  org: OrgRow;
  decision: "rejected" | "needs_info";
  reason: string | undefined;
  adminUserId: string;
  now: Date;
}

/** Records a rejection or a request for more info: claim, org status, claimant notification and audit. */
export async function recordNonApproval(db: AppDb, input: NonApprovalInput): Promise<void> {
  const { claim, org, decision, reason, adminUserId, now } = input;
  await db
    .update(orgClaim)
    .set({
      status: decision,
      reviewerId: adminUserId,
      decisionReason: reason ?? null,
      decidedAt: decision === "rejected" ? now : null,
    })
    .where(eq(orgClaim.id, claim.id));

  if (claim.kind === "new_org") {
    await db
      .update(organization)
      .set({ status: decision === "rejected" ? "rejected" : "needs_info" })
      .where(eq(organization.id, org.id));
  }

  await db.insert(notification).values({
    userId: claim.claimantUserId,
    type: `org.claim_${decision}`,
    title:
      decision === "needs_info"
        ? `More information needed for ${org.displayName}`
        : `Claim rejected for ${org.displayName}`,
    body: reason ?? "Log in to view the reviewer note.",
    href: `/org/claim/${claim.id}`,
  });

  await appendAuditEntry({
    actorUserId: adminUserId,
    actorRole: "platform_admin",
    action: `org.claim_${decision}`,
    entityType: "org_claim",
    entityId: claim.id,
    payload: { orgId: org.id },
  });
}

/** Emails the claimant that their claim was approved; skips reserved demo addresses and ignores send failures. */
export async function emailClaimApproved(db: AppDb, claim: ClaimRow, org: OrgRow): Promise<void> {
  const [claimant] = await db
    .select({ email: user.email })
    .from(user)
    .where(eq(user.id, claim.claimantUserId))
    .limit(1);
  if (!claimant?.email || claimant.email.endsWith(".example")) {
    return;
  }
  await sendEmail({
    to: claimant.email,
    subject: `${org.displayName} is verified on Offerprint`,
    text: `Your claim for ${org.displayName} (${claim.domain}) has been approved. Log in to Offerprint to get started.`,
  }).catch(() => undefined);
}
