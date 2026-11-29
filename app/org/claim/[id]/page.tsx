import { and, eq } from "drizzle-orm";
import { notFound } from "next/navigation";
import { AppHeader } from "@/components/AppHeader";
import { ClaimProofForm } from "@/components/org/ClaimProofForm";
import { requireSession } from "@/server/auth/guards";
import { getDb } from "@/server/db";
import { organization, orgClaim } from "@/server/db/schema";

export const instant = false;

export default async function OrgClaimPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const session = await requireSession();
  const { id } = await params;

  const db = getDb();
  const [row] = await db
    .select({
      claim: orgClaim,
      org: organization,
    })
    .from(orgClaim)
    .innerJoin(organization, eq(orgClaim.orgId, organization.id))
    .where(and(eq(orgClaim.id, id), eq(orgClaim.claimantUserId, session.user.id)))
    .limit(1);

  if (!row) {
    notFound();
  }

  const { claim, org } = row;
  const canEdit = claim.status === "pending" || claim.status === "needs_info";

  return (
    <div className="min-h-screen bg-paper text-ink">
      <AppHeader session={session} />
      <main id="main-content" className="mx-auto max-w-2xl px-4 py-8 sm:px-6">
        <h1 className="text-[25px] font-semibold text-ink">
          Prove you can act for {claim.domain}
        </h1>
        <p className="mt-1 text-[14px] text-muted-ink">
          Status: <strong className="text-ink">{claim.status}</strong>
          {claim.decisionReason ? ` — ${claim.decisionReason}` : ""}
        </p>

        <div className="mt-6 rounded-[8px] border border-rule bg-sheet p-6">
          {canEdit ? (
            <ClaimProofForm
              claimId={claim.id}
              domain={claim.domain}
              orgName={org.displayName}
              dnsToken={claim.dnsToken}
              defaultLegalName={org.legalName ?? org.displayName}
              defaultRegistrationKind={org.registrationKind ?? "cin"}
              defaultRegistrationId={org.registrationId ?? ""}
              defaultAddress={org.address ?? ""}
              defaultWebsite={org.website ?? `https://${claim.domain}`}
            />
          ) : (
            <div className="space-y-2 text-[14px]">
              <p className="font-medium text-ink">
                {claim.status === "submitted"
                  ? "Your claim is in the platform review queue."
                  : `This claim is ${claim.status}.`}
              </p>
              <p className="text-muted-ink">
                Organization: {org.legalName ?? org.displayName} ({claim.domain})
              </p>
            </div>
          )}
        </div>
      </main>
    </div>
  );
}
