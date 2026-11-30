import "server-only";
import { randomBytes } from "node:crypto";
import { and, count, eq } from "drizzle-orm";
import { CLAIM_EXPIRY_DAYS } from "@/lib/constants";
import { appendAuditEntry } from "@/server/audit/append-audit-entry";
import type { ActionResult } from "@/server/auth/guards";
import type { PendingSignupPayload } from "@/server/auth/pending-record";
import type { AppDb } from "@/server/db";
import { membership, organization, orgClaim, verificationRequest } from "@/server/db/schema";

interface SignupOutcome {
  message: string;
  redirectTo: string;
  showRegisterOrgLink?: boolean;
  waitingVerificationCount?: number;
}

async function findOrgByDomain(db: AppDb, domain: string) {
  const [existingOrg] = await db
    .select()
    .from(organization)
    .where(eq(organization.primaryDomain, domain))
    .limit(1);
  return existingOrg;
}

async function countWaitingRequests(db: AppDb, domain: string): Promise<number> {
  const [row] = await db
    .select({ value: count() })
    .from(verificationRequest)
    .where(and(eq(verificationRequest.domain, domain), eq(verificationRequest.status, "open")));
  return Number(row?.value ?? 0);
}

/** Files a pending join request for a new staff user and tells them what happens next for their domain. */
export async function requestStaffAccess(
  db: AppDb,
  target: { userId: string; domain: string },
): Promise<ActionResult<SignupOutcome>> {
  const { userId, domain } = target;
  const existingOrg = await findOrgByDomain(db, domain);
  const waitingVerificationCount = await countWaitingRequests(db, domain);

  if (!existingOrg) {
    return {
      ok: true,
      data: {
        message: `Nobody from ${domain} has registered yet. Ask your company admin to register, or register your company yourself.`,
        redirectTo: "/login?verified=1",
        showRegisterOrgLink: true,
        waitingVerificationCount,
      },
    };
  }

  await db.insert(membership).values({
    orgId: existingOrg.id,
    userId,
    role: "member",
    permissions: [],
    status: "pending",
  });

  const message =
    existingOrg.status === "verified"
      ? `Request sent to ${existingOrg.displayName}'s admin. You'll get access once approved.`
      : `${existingOrg.displayName} is still being verified. Your request reaches its admin once it's approved.`;
  return {
    ok: true,
    data: { message, redirectTo: "/login?verified=1", waitingVerificationCount },
  };
}

/** Registers a new organization (or reuses a pending one for the domain) and opens the claim the user must prove. */
export async function registerOrganizationClaim(
  db: AppDb,
  target: { userId: string; domain: string; pending: PendingSignupPayload },
): Promise<ActionResult<SignupOutcome>> {
  const { userId, domain, pending } = target;
  const existingOrg = await findOrgByDomain(db, domain);
  if (existingOrg?.status === "verified") {
    return {
      ok: false,
      error: {
        code: "ORG_ALREADY_VERIFIED",
        message: `${existingOrg.displayName} is already on Offerprint. Ask your company admin to add you.`,
      },
    };
  }

  let orgId = existingOrg?.id;
  if (!orgId) {
    const [newOrg] = await db
      .insert(organization)
      .values({
        type: pending.orgType ?? "company",
        displayName: pending.orgDisplayName || domain,
        primaryDomain: domain,
        status: "pending",
      })
      .returning({ id: organization.id });
    orgId = newOrg.id;
  }

  const [claim] = await db
    .insert(orgClaim)
    .values({
      kind: "new_org",
      domain,
      orgId,
      claimantUserId: userId,
      status: "pending",
      dnsToken: randomBytes(16).toString("hex"),
      expiresAt: new Date(Date.now() + CLAIM_EXPIRY_DAYS * 24 * 60 * 60_000),
    })
    .returning({ id: orgClaim.id });

  await appendAuditEntry({
    actorUserId: userId,
    actorRole: "staff",
    action: "org.claim_started",
    entityType: "org_claim",
    entityId: claim.id,
    payload: { orgId, kind: "new_org" },
  });

  return {
    ok: true,
    data: {
      message: `Account created. Log in to prove you can act for ${domain}.`,
      redirectTo: `/login?verified=1&next=/org/claim/${claim.id}`,
    },
  };
}
