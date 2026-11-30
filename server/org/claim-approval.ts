import "server-only";
import { and, eq, inArray, ne } from "drizzle-orm";
import { getDefaultPermissionsForRole, type OrgType } from "@/lib/permissions";
import { appendAuditEntry } from "@/server/audit/append-audit-entry";
import type { AppDb } from "@/server/db";
import {
  membership,
  notification,
  organization,
  orgClaim,
  orgDomain,
  verificationRequest,
} from "@/server/db/schema";

type Tx = Parameters<Parameters<AppDb["transaction"]>[0]>[0];
type OrgRow = typeof organization.$inferSelect;
type ClaimRow = typeof orgClaim.$inferSelect;

export interface ApproveClaimInput {
  claim: ClaimRow;
  org: OrgRow;
  adminUserId: string;
  reason: string | undefined;
  now: Date;
}

async function verifyNewOrganization(tx: Tx, { claim, org, now }: ApproveClaimInput): Promise<void> {
  await tx
    .update(organization)
    .set({ status: "verified", verifiedAt: now })
    .where(eq(organization.id, org.id));

  await tx
    .insert(orgDomain)
    .values({
      orgId: org.id,
      domain: claim.domain,
      verifiedVia: org.dnsVerifiedAt ? "dns_txt" : "admin_review",
      verifiedAt: now,
    })
    .onConflictDoNothing();

  await tx
    .update(verificationRequest)
    .set({ orgId: org.id })
    .where(eq(verificationRequest.domain, claim.domain));
}

async function removeCurrentOwners(tx: Tx, { org, now }: ApproveClaimInput): Promise<void> {
  await tx
    .update(membership)
    .set({ status: "removed", endedAt: now })
    .where(
      and(
        eq(membership.orgId, org.id),
        eq(membership.role, "owner"),
        eq(membership.status, "active"),
      ),
    );
}

async function makeClaimantOwner(tx: Tx, { claim, org, adminUserId }: ApproveClaimInput): Promise<void> {
  const ownerPermissions = [...getDefaultPermissionsForRole("owner", org.type as OrgType)];
  const [existingMembership] = await tx
    .select({ id: membership.id })
    .from(membership)
    .where(and(eq(membership.orgId, org.id), eq(membership.userId, claim.claimantUserId)))
    .limit(1);

  if (existingMembership) {
    await tx
      .update(membership)
      .set({
        role: "owner",
        permissions: ownerPermissions,
        status: "active",
        approvedBy: adminUserId,
        endedAt: null,
      })
      .where(eq(membership.id, existingMembership.id));
    return;
  }
  await tx.insert(membership).values({
    orgId: org.id,
    userId: claim.claimantUserId,
    role: "owner",
    permissions: ownerPermissions,
    status: "active",
    approvedBy: adminUserId,
  });
}

async function closeClaims(tx: Tx, input: ApproveClaimInput): Promise<void> {
  const { claim, adminUserId, reason, now } = input;
  await tx
    .update(orgClaim)
    .set({
      status: "approved",
      reviewerId: adminUserId,
      decisionReason: reason ?? null,
      decidedAt: now,
    })
    .where(eq(orgClaim.id, claim.id));

  await tx
    .update(orgClaim)
    .set({
      status: "rejected",
      reviewerId: adminUserId,
      decisionReason: "Another claim for this domain was approved first.",
      decidedAt: now,
    })
    .where(
      and(
        eq(orgClaim.domain, claim.domain),
        ne(orgClaim.id, claim.id),
        inArray(orgClaim.status, ["pending", "submitted", "needs_info"]),
      ),
    );
}

/** Applies an approved claim atomically: verify or take over the org, make the claimant owner, notify, audit. */
export async function approveClaimInTransaction(tx: Tx, input: ApproveClaimInput): Promise<void> {
  const { claim, org, adminUserId } = input;
  if (claim.kind === "new_org") {
    await verifyNewOrganization(tx, input);
  } else {
    await removeCurrentOwners(tx, input);
  }
  await makeClaimantOwner(tx, input);
  await closeClaims(tx, input);

  await tx.insert(notification).values({
    userId: claim.claimantUserId,
    type: "org.verified",
    title: `${org.displayName} is now verified`,
    body: "Your organization claim was approved. You can now manage your team and offers.",
    href: "/dashboard",
  });

  await appendAuditEntry(
    {
      actorUserId: adminUserId,
      actorRole: "platform_admin",
      action: "org.claim_approved",
      entityType: "org_claim",
      entityId: claim.id,
      payload: { orgId: org.id, kind: claim.kind },
    },
    tx,
  );
}
