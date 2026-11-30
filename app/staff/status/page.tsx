import { and, count, desc, eq } from "drizzle-orm";
import { AppHeader } from "@/components/AppHeader";
import { StaffStatusCard } from "@/components/staff/StaffStatusCard";
import { extractRegistrableDomain } from "@/lib/domains/classify-email-domain";
import { requireSession } from "@/server/auth/guards";
import { getDb } from "@/server/db";
import { membership, organization, orgClaim, verificationRequest } from "@/server/db/schema";

export const instant = false;

async function orgHasActiveAdmin(orgId: string): Promise<boolean> {
  const activeMembers = await getDb()
    .select({ role: membership.role, permissions: membership.permissions })
    .from(membership)
    .where(and(eq(membership.orgId, orgId), eq(membership.status, "active")));
  return activeMembers.some((m) => m.role === "owner" || m.permissions.includes("manage_team"));
}

export default async function StaffStatusPage() {
  const session = await requireSession();
  const domain = extractRegistrableDomain(session.user.email) ?? "";
  const db = getDb();

  const [org] = await db
    .select()
    .from(organization)
    .where(eq(organization.primaryDomain, domain))
    .limit(1);

  const [latestMembership] = await db
    .select()
    .from(membership)
    .where(eq(membership.userId, session.user.id))
    .orderBy(desc(membership.createdAt))
    .limit(1);

  const [latestClaim] = await db
    .select()
    .from(orgClaim)
    .where(eq(orgClaim.claimantUserId, session.user.id))
    .orderBy(desc(orgClaim.createdAt))
    .limit(1);

  const [waitingCountRow] = await db
    .select({ value: count() })
    .from(verificationRequest)
    .where(and(eq(verificationRequest.domain, domain), eq(verificationRequest.status, "open")));

  const hasActiveAdmin = org && org.status === "verified" ? await orgHasActiveAdmin(org.id) : false;

  return (
    <div className="min-h-screen bg-paper text-ink">
      <AppHeader session={session} />
      <main id="main-content" className="mx-auto max-w-2xl px-4 py-8 sm:px-6">
        <h1 className="text-[25px] font-semibold text-ink">Organization access status</h1>

        <StaffStatusCard
          domain={domain}
          org={org}
          membershipStatus={latestMembership?.status ?? null}
          claim={latestClaim ?? null}
          hasActiveAdmin={hasActiveAdmin}
          waitingCount={Number(waitingCountRow?.value ?? 0)}
        />
      </main>
    </div>
  );
}
