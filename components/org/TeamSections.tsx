import {
  decideJoinRequestAction,
  removeMemberAction,
  updateMemberPermissionsAction,
} from "@/server/actions/org/team";

export type TeamMember = {
  id: string;
  role: string;
  permissions: string[];
  userName: string;
  userEmail: string;
  userDesignation: string | null;
};

/** Warns when the organization has fewer than two active admins. */
export function AdminCountNote({ adminCount }: { adminCount: number }) {
  if (adminCount >= 2) {
    return null;
  }
  return (
    <div role="note" className="rounded-[8px] border border-pending bg-sheet p-4 text-[14px] text-pending">
      {adminCount === 0
        ? "No active admin. Someone with a domain email can file a takeover claim."
        : "Recommend at least two admins so your organization is never locked out."}
    </div>
  );
}

function JoinRequestItem({ req, permissions }: { req: TeamMember; permissions: string[] }) {
  return (
    <li className="rounded-[4px] border border-rule bg-paper p-4">
      <div>
        <p className="text-[14px] font-medium text-ink">{req.userName}</p>
        <p className="text-[12.8px] text-muted-ink">
          {req.userEmail}
          {req.userDesignation ? ` · ${req.userDesignation}` : ""}
        </p>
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
          {permissions.map((perm) => (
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
  );
}

/** Pending join requests, each with the permissions to grant on approval. */
export function JoinRequestsSection({ requests, allowedPerms }: { requests: TeamMember[]; allowedPerms: readonly string[] }) {
  const grantable = allowedPerms.filter((p) => p !== "manage_admins");
  return (
    <section aria-labelledby="join-requests-heading" className="rounded-[8px] border border-rule bg-sheet p-6">
      <h2 id="join-requests-heading" className="text-[20px] font-semibold text-ink">
        Pending join requests ({requests.length})
      </h2>
      {requests.length === 0 ? (
        <p className="mt-2 text-[14px] text-muted-ink">No pending join requests.</p>
      ) : (
        <ul className="mt-4 space-y-4">
          {requests.map((req) => (
            <JoinRequestItem key={req.id} req={req} permissions={grantable} />
          ))}
        </ul>
      )}
    </section>
  );
}

function PermissionsCell({
  member,
  allowedPerms,
  canManageTeam,
  canManageAdmins,
}: {
  member: TeamMember;
  allowedPerms: readonly string[];
  canManageTeam: boolean;
  canManageAdmins: boolean;
}) {
  if (member.role === "owner") {
    return <span className="text-muted-ink">All permissions (owner)</span>;
  }
  if (!canManageTeam) {
    return <span>{member.permissions.join(", ") || "Read only"}</span>;
  }
  return (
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
            <input type="checkbox" name="permissions" value={perm} defaultChecked={member.permissions.includes(perm)} />
            <span>{perm}</span>
          </label>
        ))}
      <button
        type="submit"
        className="inline-flex min-h-11 items-center rounded-[4px] border border-rule bg-sheet px-2.5 py-1 text-[12.8px] font-medium text-stamp"
      >
        Save
      </button>
    </form>
  );
}

function RemoveMemberForm({ membershipId }: { membershipId: string }) {
  return (
    <form
      action={async (fd) => {
        "use server";
        await removeMemberAction(fd);
      }}
    >
      <input type="hidden" name="membershipId" value={membershipId} />
      <button
        type="submit"
        className="inline-flex min-h-11 items-center rounded-[4px] border border-rule px-3 text-[12.8px] font-medium text-rejected"
      >
        Remove
      </button>
    </form>
  );
}

/** Table of active members with permission editing and removal for team managers. */
export function ActiveMembersSection({
  members,
  allowedPerms,
  canManageTeam,
  canManageAdmins,
}: {
  members: TeamMember[];
  allowedPerms: readonly string[];
  canManageTeam: boolean;
  canManageAdmins: boolean;
}) {
  return (
    <section aria-labelledby="active-members-heading" className="rounded-[8px] border border-rule bg-sheet p-6">
      <h2 id="active-members-heading" className="text-[20px] font-semibold text-ink">
        Active members ({members.length})
      </h2>
      <div className="mt-4 overflow-x-auto">
        <table className="w-full border-collapse text-left text-[14px]">
          <caption className="sr-only">Active organization members</caption>
          <thead>
            <tr className="border-b border-rule text-muted-ink">
              <th scope="col" className="py-2 pr-4 font-medium">Name</th>
              <th scope="col" className="py-2 pr-4 font-medium">Role</th>
              <th scope="col" className="py-2 pr-4 font-medium">Permissions</th>
              {canManageTeam ? <th scope="col" className="py-2 font-medium">Actions</th> : null}
            </tr>
          </thead>
          <tbody className="divide-y divide-rule">
            {members.map((member) => (
              <tr key={member.id}>
                <td className="py-3 pr-4">
                  <p className="font-medium text-ink">{member.userName}</p>
                  <p className="text-[12.8px] text-muted-ink">{member.userEmail}</p>
                </td>
                <td className="py-3 pr-4">{member.role}</td>
                <td className="py-3 pr-4">
                  <PermissionsCell
                    member={member}
                    allowedPerms={allowedPerms}
                    canManageTeam={canManageTeam}
                    canManageAdmins={canManageAdmins}
                  />
                </td>
                {canManageTeam ? (
                  <td className="py-3">{member.role !== "owner" ? <RemoveMemberForm membershipId={member.id} /> : null}</td>
                ) : null}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </section>
  );
}
