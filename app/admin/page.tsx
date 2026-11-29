import { desc, eq, inArray } from "drizzle-orm";
import { redirect } from "next/navigation";
import { AdminClaimReviewCard } from "@/components/admin/AdminClaimReviewCard";
import { AppHeader } from "@/components/AppHeader";
import { decideOrgChangeAction } from "@/server/actions/org";
import { requireSession } from "@/server/auth/guards";
import { getDb } from "@/server/db";
import { organization, orgChangeRequest, orgClaim, user } from "@/server/db/schema";

export default async function AdminPage() {
  const session = await requireSession();
  if (session.user.kind !== "platform_admin") {
    redirect("/dashboard");
  }

  const db = getDb();
  const claims = await db
    .select({
      claim: orgClaim,
      org: organization,
      claimantName: user.name,
      claimantEmail: user.email,
    })
    .from(orgClaim)
    .innerJoin(organization, eq(orgClaim.orgId, organization.id))
    .innerJoin(user, eq(orgClaim.claimantUserId, user.id))
    .where(inArray(orgClaim.status, ["submitted", "needs_info", "pending"]))
    .orderBy(desc(orgClaim.createdAt));

  const changeRequests = await db
    .select({
      cr: orgChangeRequest,
      orgName: organization.displayName,
    })
    .from(orgChangeRequest)
    .innerJoin(organization, eq(orgChangeRequest.orgId, organization.id))
    .where(inArray(orgChangeRequest.status, ["pending", "needs_info"]))
    .orderBy(desc(orgChangeRequest.createdAt));

  return (
    <div className="min-h-screen bg-paper text-ink">
      <AppHeader session={session} />
      <main id="main-content" className="mx-auto max-w-5xl space-y-8 px-4 py-8 sm:px-6">
        <h1 className="text-[25px] font-semibold text-ink">Platform admin queues</h1>

        <section aria-labelledby="admin-claims-heading" className="space-y-4">
          <h2 id="admin-claims-heading" className="text-[20px] font-semibold text-ink">
            Organization claims ({claims.length})
          </h2>
          {claims.length === 0 ? (
            <p className="rounded-[8px] border border-rule bg-sheet p-5 text-[14px] text-muted-ink">
              No organization claims waiting for review.
            </p>
          ) : (
            <div className="space-y-4">
              {claims.map(({ claim, org, claimantName, claimantEmail }) => (
                <AdminClaimReviewCard
                  key={claim.id}
                  claimId={claim.id}
                  kind={claim.kind}
                  status={claim.status}
                  domain={claim.domain}
                  orgName={org.displayName}
                  legalName={org.legalName}
                  registrationKind={org.registrationKind}
                  registrationId={org.registrationId}
                  website={org.website}
                  claimantName={claimantName}
                  claimantEmail={claimantEmail}
                  dnsVerified={org.dnsVerifiedAt !== null}
                  authorizationDocumentId={claim.authorizationDocumentId}
                />
              ))}
            </div>
          )}
        </section>

        <section aria-labelledby="admin-changes-heading" className="space-y-4">
          <h2 id="admin-changes-heading" className="text-[20px] font-semibold text-ink">
            Locked-field change requests ({changeRequests.length})
          </h2>
          {changeRequests.length === 0 ? (
            <p className="rounded-[8px] border border-rule bg-sheet p-5 text-[14px] text-muted-ink">
              No change requests waiting for review.
            </p>
          ) : (
            <div className="space-y-4">
              {changeRequests.map(({ cr, orgName }) => (
                <div key={cr.id} className="rounded-[8px] border border-rule bg-sheet p-5 text-[14px]">
                  <p className="font-semibold text-ink">
                    {orgName} — {cr.field}
                  </p>
                  <p className="mt-1 text-muted-ink">
                    Old: {cr.oldValue || "—"} → New: <strong className="text-ink">{cr.newValue}</strong>
                  </p>
                  <p className="mt-1">Reason: {cr.reason}</p>
                  <p className="mt-1">
                    <a
                      href={`/api/documents/${cr.proofDocumentId}`}
                      target="_blank"
                      rel="noreferrer"
                      className="text-stamp underline"
                    >
                      Open proof document
                    </a>
                  </p>
                  <form
                    action={async (fd) => {
                      "use server";
                      await decideOrgChangeAction(fd);
                    }}
                    className="mt-3 flex flex-wrap gap-2"
                  >
                    <input type="hidden" name="requestId" value={cr.id} />
                    <button
                      type="submit"
                      name="decision"
                      value="approved"
                      className="inline-flex min-h-11 items-center rounded-[4px] bg-verified px-4 py-1.5 text-[14px] font-medium text-white"
                    >
                      Approve
                    </button>
                    <button
                      type="submit"
                      name="decision"
                      value="rejected"
                      className="inline-flex min-h-11 items-center rounded-[4px] border border-rejected bg-sheet px-4 py-1.5 text-[14px] font-medium text-rejected"
                    >
                      Reject
                    </button>
                  </form>
                </div>
              ))}
            </div>
          )}
        </section>
      </main>
    </div>
  );
}
