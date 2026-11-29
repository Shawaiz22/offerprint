import { and, eq } from "drizzle-orm";
import { redirect } from "next/navigation";
import { AppHeader } from "@/components/AppHeader";
import { InviteAdminForm } from "@/components/org/InviteAdminForm";
import { can, getAllowedPermissionsForOrgType } from "@/lib/permissions";
import {
  decideJoinRequestAction,
  removeMemberAction,
  updateMemberPermissionsAction,
} from "@/server/actions/org";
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

        {adminCount < 2 ? (
          <div
            role="note"
            className="rounded-[8px] border border-pending bg-sheet p-4 text-[14px] text-pending"
          >
            {adminCount === 0
              ? "No active admin. Someone with a domain email can file a takeover claim."
              : "Recommend at least two admins so your organization is never locked out."}
          </div>
        ) : null}

        {canManageTeam ? (
          <section
            aria-labelledby="join-requests-heading"
            className="rounded-[8px] border border-rule bg-sheet p-6"
          >
            <h2 id="join-requests-heading" className="text-[20px] font-semibold text-ink">
              Pending join requests ({pendingRequests.length})
            </h2>
            {pendingRequests.length === 0 ? (
              <p className="mt-2 text-[14px] text-muted-ink">No pending join requests.</p>
            ) : (
              <ul className="mt-4 space-y-4">
                {pendingRequests.map((req) => (
                  <li key={req.id} className="rounded-[4px] border border-rule bg-paper p-4">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div>
                        <p className="text-[14px] font-medium text-ink">{req.userName}</p>
                        <p className="text-[12.8px] text-muted-ink">
                          {req.userEmail}
                          {req.userDesignation ? ` · ${req.userDesignation}` : ""}
                        </p>
                      </div>
                    </div>
                    <form
                      action={async (fd) => {
                        "use server";
                        await decideJoinRequestAction(fd);
                      }}
                      className="mt-3 space-y-3"
                    >
                      <input type="hidden" name="membershipId" value={req.id} />
                      <div className="flex flex-wrap gap-3">
                        {allowedPerms
                          .filter((p) => p !== "manage_admins")
                          .map((perm) => (
                            <label key={perm} className="inline-flex items-center gap-1.5 text-[14px]">
                              <input type="checkbox" name="permissions" value={perm} />
                              <span>{perm}</span>
                            </label>
                          ))}
                      </div>
                      <div className="flex gap-2">
                        <button
                          type="submit"
                          name="decision"
                          value="approve"
                          className="inline-flex min-h-11 items-center rounded-[4px] bg-stamp px-4 py-1.5 text-[14px] font-medium text-white"
                        >
                          Approve
                        </button>
                        <button
                          type="submit"
                          name="decision"
                          value="reject"
                          className="inline-flex min-h-11 items-center rounded-[4px] border border-rule bg-sheet px-4 py-1.5 text-[14px] font-medium text-rejected"
                        >
                          Reject
                        </button>
                      </div>
                    </form>
                  </li>
                ))}
              </ul>
            )}
          </section>
        ) : null}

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

        <section
          aria-labelledby="active-members-heading"
          className="rounded-[8px] border border-rule bg-sheet p-6"
        >
          <h2 id="active-members-heading" className="text-[20px] font-semibold text-ink">
            Active members ({activeMembers.length})
          </h2>
          <div className="mt-4 overflow-x-auto">
            <table className="w-full border-collapse text-left text-[14px]">
              <caption className="sr-only">Active organization members</caption>
              <thead>
                <tr className="border-b border-rule text-muted-ink">
                  <th className="py-2 pr-4 font-medium">Name</th>
                  <th className="py-2 pr-4 font-medium">Role</th>
                  <th className="py-2 pr-4 font-medium">Permissions</th>
                  {canManageTeam ? <th className="py-2 font-medium">Actions</th> : null}
                </tr>
              </thead>
              <tbody className="divide-y divide-rule">
                {activeMembers.map((member) => (
                  <tr key={member.id}>
                    <td className="py-3 pr-4">
                      <p className="font-medium text-ink">{member.userName}</p>
                      <p className="text-[12.8px] text-muted-ink">{member.userEmail}</p>
                    </td>
                    <td className="py-3 pr-4">{member.role}</td>
                    <td className="py-3 pr-4">
                      {member.role === "owner" ? (
                        <span className="text-muted-ink">All permissions (owner)</span>
                      ) : canManageTeam ? (
                        <form
                          action={async (fd) => {
                            "use server";
                            await updateMemberPermissionsAction(fd);
                          }}
                          className="flex flex-wrap items-center gap-2"
                        >
                          <input type="hidden" name="membershipId" value={member.id} />
                          {allowedPerms
                            .filter((p) => p !== "manage_admins" || canManageAdmins)
                            .map((perm) => (
                              <label key={perm} className="inline-flex items-center gap-1 text-[12.8px]">
                                <input
                                  type="checkbox"
                                  name="permissions"
                                  value={perm}
                                  defaultChecked={member.permissions.includes(perm)}
                                />
                                <span>{perm}</span>
                              </label>
                            ))}
                          <button
                            type="submit"
                            className="rounded-[4px] border border-rule bg-sheet px-2.5 py-1 text-[12.8px] font-medium text-stamp"
                          >
                            Save
                          </button>
                        </form>
                      ) : (
                        <span>{member.permissions.join(", ") || "Read only"}</span>
                      )}
                    </td>
                    {canManageTeam ? (
                      <td className="py-3">
                        {member.role !== "owner" ? (
                          <form
                            action={async (fd) => {
                              "use server";
                              await removeMemberAction(fd);
                            }}
                          >
                            <input type="hidden" name="membershipId" value={member.id} />
                            <button
                              type="submit"
                              className="inline-flex min-h-11 items-center rounded-[4px] border border-rule px-3 text-[12.8px] font-medium text-rejected"
                            >
                              Remove
                            </button>
                          </form>
                        ) : null}
                      </td>
                    ) : null}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>
      </main>
    </div>
  );
}
