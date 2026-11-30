import { and, eq, isNull } from "drizzle-orm";
import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { AppHeader } from "@/components/AppHeader";
import { BatchOffersSection, ScheduledBatchControls } from "@/components/hr/BatchDetailSections";
import { requireSession } from "@/server/auth/guards";
import { getDb } from "@/server/db";
import { offer, offerBatch } from "@/server/db/schema";
import { processDueBatches } from "@/server/offers/process-batches";

export const instant = false;

export default async function HrBatchDetailPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const session = await requireSession();
  if (!session.organization) {
    redirect("/dashboard");
  }

  await processDueBatches();

  const { id } = await params;
  const db = getDb();
  const [batch] = await db
    .select()
    .from(offerBatch)
    .where(and(eq(offerBatch.id, id), eq(offerBatch.orgId, session.organization.id)))
    .limit(1);

  if (!batch) {
    notFound();
  }

  const offers = await db
    .select()
    .from(offer)
    .where(and(eq(offer.batchId, batch.id), isNull(offer.deletedAt)));

  return (
    <div className="min-h-screen bg-paper text-ink">
      <AppHeader session={session} />
      <main id="main-content" className="mx-auto max-w-5xl space-y-6 px-4 py-8 sm:px-6">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div>
            <h1 className="text-[25px] font-semibold text-ink">Offer batch</h1>
            <p className="text-[14px] text-muted-ink">
              {batch.rowCount} offer{batch.rowCount === 1 ? "" : "s"} · Status:{" "}
              <strong className="text-ink">{batch.status}</strong>
            </p>
          </div>
          <Link href="/hr" className="text-[14px] text-stamp underline">
            Back to HR portal
          </Link>
        </div>

        {batch.status === "scheduled" ? (
          <ScheduledBatchControls batchId={batch.id} sendAfterIso={batch.sendAfter.toISOString()} />
        ) : null}
        <BatchOffersSection offers={offers} />
      </main>
    </div>
  );
}
