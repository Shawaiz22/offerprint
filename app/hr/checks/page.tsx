import { and, desc, eq, gt, isNull } from "drizzle-orm";
import Link from "next/link";
import { redirect } from "next/navigation";
import { AppHeader } from "@/components/AppHeader";
import { ApprovedOfferCards, SentRequestsSection } from "@/components/hr/ConsentedOffers";
import { RequestConsentForm } from "@/components/hr/RequestConsentForm";
import { can } from "@/lib/permissions";
import { requireSession } from "@/server/auth/guards";
import { getDb } from "@/server/db";
import {
  consentGrant,
  consentRequest,
  dataAccessLog,
  offer,
} from "@/server/db/schema";

export const instant = false;

export default async function HrChecksPage() {
  const session = await requireSession();
  if (!session.organization || !can(session.membership, "check_candidates", session.sanctions)) {
    redirect("/hr");
  }

  const db = getDb();
  const org = session.organization;
  const now = new Date();

  const [requests, grants] = await Promise.all([
    db
      .select()
      .from(consentRequest)
      .where(eq(consentRequest.requesterOrgId, org.id))
      .orderBy(desc(consentRequest.createdAt))
      .limit(20),
    db
      .select({ grant: consentGrant, req: consentRequest, off: offer })
      .from(consentGrant)
      .innerJoin(consentRequest, eq(consentGrant.consentRequestId, consentRequest.id))
      .innerJoin(offer, eq(consentGrant.offerId, offer.id))
      .where(
        and(
          eq(consentRequest.requesterOrgId, org.id),
          eq(consentRequest.status, "approved"),
          isNull(consentGrant.revokedAt),
          gt(consentGrant.expiresAt, now),
          isNull(offer.deletedAt),
        ),
      )
      .orderBy(desc(consentGrant.createdAt)),
  ]);

  const views = grants.flatMap(({ grant, off }) =>
    off.candidateUserId
      ? [
          {
            viewerUserId: session.user.id,
            viewerOrgId: org.id,
            candidateUserId: off.candidateUserId,
            offerId: off.id,
            fields: grant.fields,
            via: "consent" as const,
          },
        ]
      : [],
  );
  if (views.length > 0) {
    await db.insert(dataAccessLog).values(views);
  }

  return (
    <div className="min-h-screen bg-paper text-ink">
      <AppHeader session={session} />
      <main id="main-content" className="mx-auto max-w-5xl space-y-6 px-4 py-8 sm:px-6">
        <div className="flex items-center justify-between">
          <div>
            <h1 className="text-[25px] font-semibold text-ink">Candidate checks</h1>
            <p className="text-[14px] text-muted-ink">
              Request consent to view verified offer details. Every view is logged.
            </p>
          </div>
          <Link href="/hr" className="text-[14px] text-stamp underline">
            Back to HR portal
          </Link>
        </div>

        <section className="rounded-[8px] border border-rule bg-sheet p-6">
          <h2 className="mb-4 text-[20px] font-semibold text-ink">Request consent</h2>
          <RequestConsentForm />
        </section>

        <ApprovedOfferCards grants={grants} />
        <SentRequestsSection requests={requests} />
      </main>
    </div>
  );
}
