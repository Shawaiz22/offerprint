import { and, eq } from "drizzle-orm";
import { redirect } from "next/navigation";
import { AppHeader } from "@/components/AppHeader";
import { InviteAdminForm } from "@/components/org/InviteAdminForm";
import { ActiveMembersSection, AdminCountNote, JoinRequestsSection } from "@/components/org/TeamSections";
import { can, getAllowedPermissionsForOrgType } from "@/lib/permissions";
import { requireSession } from "@/server/auth/guards";
import { getDb } from "@/server/db";
import { membership, user } from "@/server/db/schema";

export const instant = false;

export default async function OrgTeamPage() {
  const session = await requireSession();
  if (!session.organization || !session.membership) {
    redirect("/dashboard");
  }

  const org = session.organization;
  const canManageTeam = can(session.membership, "manage_team", session.sanctions);
  const canManageAdmins = can(session.membership, "manage_admins", session.sanctions);
  const allowedPerms = getAllowedPermissionsForOrgType(org.type);

  const db = getDb();
  const rows = await db
    .select({
      id: membership.id,
      userId: membership.userId,
      role: membership.role,
      status: membership.status,
      permissions: membership.permissions,
      userName: user.name,
      userEmail: user.email,
      userDesignation: user.designation,
    })
    .from(membership)
    .innerJoin(user, eq(membership.userId, user.id))
    .where(and(eq(membership.orgId, org.id)));

  const activeMembers = rows.filter((r) => r.status === "active");
  const pendingRequests = rows.filter((r) => r.status === "pending");
  const adminCount = activeMembers.filter(
    (m) => m.role === "owner" || m.role === "admin" || m.permissions.includes("manage_team"),
  ).length;

  return (
    <div className="min-h-screen bg-paper text-ink">
      <AppHeader session={session} />
      <main id="main-content" className="mx-auto max-w-5xl space-y-6 px-4 py-8 sm:px-6">
        <div>
          <h1 className="text-[25px] font-semibold text-ink">Team and permissions</h1>
          <p className="mt-1 text-[14px] text-muted-ink">{org.displayName}</p>
        </div>

        <AdminCountNote adminCount={adminCount} />
        {canManageTeam ? <JoinRequestsSection requests={pendingRequests} allowedPerms={allowedPerms} /> : null}

        {canManageAdmins ? (
          <section
            aria-labelledby="invite-admin-heading"
            className="rounded-[8px] border border-rule bg-sheet p-6"
          >
            <h2 id="invite-admin-heading" className="text-[20px] font-semibold text-ink">
              Invite an admin
            </h2>
            <p className="mt-1 mb-4 text-[14px] text-muted-ink">
              Promote a verified staff colleague on {org.primaryDomain} to admin.
            </p>
            <InviteAdminForm primaryDomain={org.primaryDomain} />
          </section>
        ) : null}

        <ActiveMembersSection
          members={activeMembers}
          allowedPerms={allowedPerms}
          canManageTeam={canManageTeam}
          canManageAdmins={canManageAdmins}
        />
      </main>
    </div>
  );
}
