import { desc, eq, inArray } from "drizzle-orm";
import Link from "next/link";
import { redirect } from "next/navigation";
import { AdminClaimReviewCard } from "@/components/admin/AdminClaimReviewCard";
import { AdminTrendsChart } from "@/components/admin/AdminTrendsChart";
import { AppHeader } from "@/components/AppHeader";
import { EmptyPrintState } from "@/components/EmptyPrintState";
import { PageHeader } from "@/components/PageHeader";
import { decideOrgChangeAction } from "@/server/actions/org";
import { requireSession } from "@/server/auth/guards";
import { getDb } from "@/server/db";
import { fraudCase, organization, orgChangeRequest, orgClaim, user } from "@/server/db/schema";
import { getPlatformStats } from "@/server/queries/insights";

export const instant = false;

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

  const cases = await db
    .select()
    .from(fraudCase)
    .where(inArray(fraudCase.status, ["reported", "under_review", "awaiting_response", "appealed"]))
    .orderBy(desc(fraudCase.createdAt))
    .limit(20);

  const platformStats = await getPlatformStats();

  return (
    <div className="min-h-screen bg-paper text-ink">
      <AppHeader session={session} />
      <main id="main-content" className="mx-auto max-w-5xl space-y-8 px-4 py-8 sm:px-6">
        <PageHeader
          title="Platform admin register"
          subtitle="Organization claims, locked-field change requests, fraud cases, appeals, and audit chain."
          actions={
            <Link
              href="/admin/audit"
              className="inline-flex min-h-11 items-center rounded-[4px] border border-rule bg-sheet px-4 py-2 text-[14px] font-medium text-stamp underline hover:bg-paper"
            >
              Run audit chain check
            </Link>
          }
        />

        <section
          aria-label="Queue counts"
          className="grid grid-cols-1 divide-y divide-rule rounded-[8px] border border-rule bg-sheet sm:grid-cols-3 sm:divide-x sm:divide-y-0"
        >
          <div className="px-5 py-4">
            <p className="text-[12.8px] text-muted-ink">Open fraud cases &amp; appeals</p>
            <p className="mt-1 text-[28px] font-semibold tabular-nums text-ink">{cases.length}</p>
          </div>
          <div className="px-5 py-4">
            <p className="text-[12.8px] text-muted-ink">Pending org claims</p>
            <p className="mt-1 text-[28px] font-semibold tabular-nums text-ink">{claims.length}</p>
          </div>
          <div className="px-5 py-4">
            <p className="text-[12.8px] text-muted-ink">Change requests</p>
            <p className="mt-1 text-[28px] font-semibold tabular-nums text-ink">
              {changeRequests.length}
            </p>
          </div>
        </section>

        <section aria-labelledby="admin-cases-heading" className="space-y-4">
          <h2 id="admin-cases-heading" className="text-[20px] font-semibold text-ink">
            Fraud cases &amp; appeals ({cases.length})
          </h2>
          {cases.length === 0 ? (
            <EmptyPrintState
              title="No open fraud cases or appeals"
              description="System-opened cases and user reports waiting for review appear here."
            />
          ) : (
            <ul className="divide-y divide-rule rounded-[8px] border border-rule bg-sheet">
              {cases.map((c) => (
                <li key={c.id} className="flex flex-wrap items-center justify-between gap-2 p-4 text-[14px]">
                  <div>
                    <p className="font-medium text-ink">
                      {c.targetType} {c.targetDomain ? `(${c.targetDomain})` : ""} · {c.status}
                    </p>
                    <p className="text-muted-ink">{c.description.slice(0, 120)}</p>
                  </div>
                  <Link href={`/admin/cases/${c.id}`} className="text-stamp underline">
                    Review case
                  </Link>
                </li>
              ))}
            </ul>
          )}
        </section>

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

        <section aria-labelledby="admin-trends-heading" className="rounded-[8px] border border-rule bg-sheet p-6 space-y-4">
          <h2 id="admin-trends-heading" className="text-[20px] font-semibold text-ink">
            Verified vs withdrawn offers by organization
          </h2>
          <AdminTrendsChart
            data={platformStats.map((s) => ({
              orgName: s.orgName,
              verifiedCount: s.verifiedCount,
              withdrawnCount: s.withdrawnCount,
            }))}
          />
        </section>
      </main>
    </div>
  );
}
