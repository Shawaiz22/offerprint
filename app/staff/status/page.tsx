import { and, count, desc, eq } from "drizzle-orm";
import Link from "next/link";
import { AppHeader } from "@/components/AppHeader";
import { extractRegistrableDomain } from "@/lib/domains/classify-email-domain";
import { startTakeoverClaimAction } from "@/server/actions/org";
import { requireSession } from "@/server/auth/guards";
import { getDb } from "@/server/db";
import { membership, organization, orgClaim, verificationRequest } from "@/server/db/schema";

export const instant = false;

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

  let hasActiveAdmin = false;
  if (org && org.status === "verified") {
    const activeMembers = await db
      .select({ role: membership.role, permissions: membership.permissions })
      .from(membership)
      .where(and(eq(membership.orgId, org.id), eq(membership.status, "active")));
    hasActiveAdmin = activeMembers.some(
      (m) => m.role === "owner" || m.permissions.includes("manage_team"),
    );
  }

  return (
    <div className="min-h-screen bg-paper text-ink">
      <AppHeader session={session} />
      <main id="main-content" className="mx-auto max-w-2xl px-4 py-8 sm:px-6">
        <h1 className="text-[25px] font-semibold text-ink">Organization access status</h1>

        <div className="mt-6 space-y-4 rounded-[8px] border border-rule bg-sheet p-6 text-[14px]">
          {!org ? (
            <>
              <p>
                Nobody from <span className="font-mono">{domain}</span> has registered yet. Ask your
                company admin to register, or register your organization yourself.
              </p>
              <Link
                href="/register-company"
                className="inline-flex min-h-11 items-center rounded-[4px] bg-stamp px-4 py-2 font-medium text-white"
              >
                Register your company
              </Link>
            </>
          ) : (
            <>
              <p>
                Organization: <strong>{org.displayName}</strong> ({org.status})
              </p>
              {latestMembership ? (
                <p>
                  Your membership request status: <strong>{latestMembership.status}</strong>
                </p>
              ) : null}
              {latestClaim ? (
                <p>
                  Your latest claim ({latestClaim.kind}): <strong>{latestClaim.status}</strong> —{" "}
                  <Link href={`/org/claim/${latestClaim.id}`} className="text-stamp underline">
                    Open claim
                  </Link>
                </p>
              ) : null}
              {org.status === "verified" && !hasActiveAdmin ? (
                <div className="rounded-[4px] border border-pending bg-paper p-4">
                  <p className="font-medium text-pending">No active admin</p>
                  <p className="mt-1 text-ink">
                    This verified organization currently has no active admin. You can file a
                    takeover claim with DNS or authorization proof.
                  </p>
                  <form
                    action={async () => {
                      "use server";
                      await startTakeoverClaimAction();
                    }}
                    className="mt-3"
                  >
                    <button
                      type="submit"
                      className="inline-flex min-h-11 items-center rounded-[4px] bg-stamp px-4 py-2 font-medium text-white"
                    >
                      Start takeover claim
                    </button>
                  </form>
                </div>
              ) : null}
            </>
          )}

          {Number(waitingCountRow?.value ?? 0) > 0 ? (
            <p className="border-t border-rule pt-3 text-muted-ink">
              {waitingCountRow.value} verification request
              {Number(waitingCountRow.value) === 1 ? " is" : "s are"} waiting for {domain}.
            </p>
          ) : null}
        </div>
      </main>
    </div>
  );
}
