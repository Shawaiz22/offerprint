import { and, eq, isNull } from "drizzle-orm";
import { AppHeader } from "@/components/AppHeader";
import { AggregatesTable } from "@/components/insights/AggregatesTable";
import { CompareOffers } from "@/components/insights/CompareOffers";
import { PageHeader } from "@/components/PageHeader";
import { requireSession } from "@/server/auth/guards";
import { getDb } from "@/server/db";
import { offer } from "@/server/db/schema";
import { getVerifiedRoleAggregates } from "@/server/queries/insights";

export const instant = false;

export default async function InsightsPage() {
  const session = await requireSession();
  const aggregates = await getVerifiedRoleAggregates();

  const myOffers =
    session.user.kind === "candidate"
      ? await getDb()
          .select()
          .from(offer)
          .where(and(eq(offer.candidateUserId, session.user.id), isNull(offer.deletedAt)))
      : [];

  return (
    <div className="min-h-screen bg-paper text-ink">
      <AppHeader session={session} />
      <main id="main-content" className="mx-auto max-w-5xl space-y-8 px-4 py-8 sm:px-6">
        <PageHeader
          title="Transparency insights"
          subtitle="Verified compensation ranges are shown only for groups with 3 or more offers."
        />
        {myOffers.length > 0 ? <CompareOffers offers={myOffers} aggregates={aggregates} /> : null}
        <AggregatesTable aggregates={aggregates} />
      </main>
    </div>
  );
}
