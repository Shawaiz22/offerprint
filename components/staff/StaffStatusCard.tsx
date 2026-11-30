import Link from "next/link";
import { startTakeoverClaimAction } from "@/server/actions/org/claim-proof";

type StatusOrg = { displayName: string; status: string };

const PRIMARY = "inline-flex min-h-11 items-center rounded-[4px] bg-stamp px-4 py-2 font-medium text-white";

function TakeoverPrompt() {
  return (
    <div className="rounded-[4px] border border-pending bg-paper p-4">
      <p className="font-medium text-pending">No active admin</p>
      <p className="mt-1 text-ink">
        This verified organization currently has no active admin. You can file a takeover claim with DNS or
        authorization proof.
      </p>
      <form
        action={async () => {
          "use server";
          await startTakeoverClaimAction();
        }}
        className="mt-3"
      >
        <button type="submit" className={PRIMARY}>
          Start takeover claim
        </button>
      </form>
    </div>
  );
}

function NoOrganization({ domain }: { domain: string }) {
  return (
    <>
      <p>
        Nobody from <span className="font-mono">{domain}</span> has registered yet. Ask your company admin to
        register, or register your organization yourself.
      </p>
      <Link href="/register-company" className={PRIMARY}>
        Register your company
      </Link>
    </>
  );
}

function OrganizationStatus({
  org,
  membershipStatus,
  claim,
  hasActiveAdmin,
}: {
  org: StatusOrg;
  membershipStatus: string | null;
  claim: { id: string; kind: string; status: string } | null;
  hasActiveAdmin: boolean;
}) {
  return (
    <>
      <p>
        Organization: <strong>{org.displayName}</strong> ({org.status})
      </p>
      {membershipStatus ? (
        <p>
          Your membership request status: <strong>{membershipStatus}</strong>
        </p>
      ) : null}
      {claim ? (
        <p>
          Your latest claim ({claim.kind}): <strong>{claim.status}</strong> —{" "}
          <Link href={`/org/claim/${claim.id}`} className="text-stamp underline">
            Open claim
          </Link>
        </p>
      ) : null}
      {org.status === "verified" && !hasActiveAdmin ? <TakeoverPrompt /> : null}
    </>
  );
}

/** Tells a staff member where their organization access stands and what they can do next. */
export function StaffStatusCard({
  domain,
  org,
  membershipStatus,
  claim,
  hasActiveAdmin,
  waitingCount,
}: {
  domain: string;
  org: StatusOrg | undefined;
  membershipStatus: string | null;
  claim: { id: string; kind: string; status: string } | null;
  hasActiveAdmin: boolean;
  waitingCount: number;
}) {
  return (
    <div className="mt-6 space-y-4 rounded-[8px] border border-rule bg-sheet p-6 text-[14px]">
      {org ? (
        <OrganizationStatus org={org} membershipStatus={membershipStatus} claim={claim} hasActiveAdmin={hasActiveAdmin} />
      ) : (
        <NoOrganization domain={domain} />
      )}
      {waitingCount > 0 ? (
        <p className="border-t border-rule pt-3 text-muted-ink">
          {waitingCount} verification request{waitingCount === 1 ? " is" : "s are"} waiting for {domain}.
        </p>
      ) : null}
    </div>
  );
}
