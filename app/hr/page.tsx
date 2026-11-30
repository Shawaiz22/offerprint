import { and, count, desc, eq, isNull } from "drizzle-orm";
import { redirect } from "next/navigation";
import { AppHeader } from "@/components/AppHeader";
import { HrActions, IssuedOffersTable, RecentBatches } from "@/components/hr/HrWorkspaceSections";
import { PageHeader } from "@/components/PageHeader";
import { StatStrip } from "@/components/StatStrip";
import { can } from "@/lib/permissions";
import { requireSession } from "@/server/auth/guards";
import { getDb } from "@/server/db";
import { offer, offerBatch, verificationRequest } from "@/server/db/schema";
import { processDueBatches } from "@/server/offers/process-batches";

export const instant = false;

export default async function HrWorkspacePage() {
  const session = await requireSession();
  if (!session.organization || session.organization.type === "institution") {
    redirect("/dashboard");
  }

  await processDueBatches();

  const org = session.organization;
  const canIssue = can(session.membership, "issue_offers", session.sanctions);
  const canVerify = can(session.membership, "verify_offers", session.sanctions);
  const canCheck = can(session.membership, "check_candidates", session.sanctions);

  const db = getDb();
  const [[queueCountRow], batches, issuedOffers] = await Promise.all([
    db
      .select({ value: count() })
      .from(verificationRequest)
      .where(and(eq(verificationRequest.orgId, org.id), eq(verificationRequest.status, "open"))),
    db.select().from(offerBatch).where(eq(offerBatch.orgId, org.id)).orderBy(desc(offerBatch.createdAt)).limit(5),
    db
      .select()
      .from(offer)
      .where(and(eq(offer.orgId, org.id), isNull(offer.deletedAt)))
      .orderBy(desc(offer.createdAt))
      .limit(20),
  ]);

  const openQueueCount = Number(queueCountRow?.value ?? 0);
  const acceptedCount = issuedOffers.filter(
    (o) => o.offerStatus === "Accepted" || o.offerStatus === "Joined",
  ).length;

  return (
    <div className="min-h-screen bg-paper text-ink">
      <AppHeader session={session} />
      <main id="main-content" className="mx-auto max-w-6xl space-y-6 px-4 py-8 sm:px-6">
        <PageHeader
          title="HR portal"
          subtitle={org.displayName}
          actions={
            <HrActions canIssue={canIssue} canVerify={canVerify} canCheck={canCheck} openQueueCount={openQueueCount} />
          }
        />

        <StatStrip
          label="Register summary"
          items={[
            { label: "Open verification queue", value: openQueueCount },
            { label: "Issued offers (register)", value: issuedOffers.length },
            { label: "Accepted or joined", value: acceptedCount, tone: "verified" },
          ]}
        />
        <RecentBatches batches={batches} canIssue={canIssue} />
        <IssuedOffersTable offers={issuedOffers} />
      </main>
    </div>
  );
}
