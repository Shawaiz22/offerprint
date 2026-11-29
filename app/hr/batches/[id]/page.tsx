import { and, eq, isNull } from "drizzle-orm";
import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { AppHeader } from "@/components/AppHeader";
import { BatchCountdown } from "@/components/hr/BatchCountdown";
import { formatInr } from "@/lib/format";
import { sendBatchNowAction, undoBatchAction } from "@/server/actions/offers";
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
          <div className="flex flex-wrap items-center justify-between gap-4 rounded-[8px] border border-pending bg-sheet p-5">
            <div>
              <BatchCountdown sendAfterIso={batch.sendAfter.toISOString()} />
              <p className="mt-1 text-[14px] text-muted-ink">
                Candidates cannot see these offers until the batch sends.
              </p>
            </div>
            <div className="flex flex-wrap gap-3">
              <form
                action={async (fd) => {
                  "use server";
                  await sendBatchNowAction(fd);
                }}
              >
                <input type="hidden" name="batchId" value={batch.id} />
                <button
                  type="submit"
                  className="inline-flex min-h-11 items-center rounded-[4px] bg-stamp px-4 py-2 text-[14px] font-medium text-white"
                >
                  Send now
                </button>
              </form>
              <form
                action={async (fd) => {
                  "use server";
                  await undoBatchAction(fd);
                }}
              >
                <input type="hidden" name="batchId" value={batch.id} />
                <button
                  type="submit"
                  className="inline-flex min-h-11 items-center rounded-[4px] border border-rejected bg-sheet px-4 py-2 text-[14px] font-medium text-rejected"
                >
                  Undo batch
                </button>
              </form>
            </div>
          </div>
        ) : null}

        <section className="rounded-[8px] border border-rule bg-sheet p-6">
          <h2 className="mb-3 text-[20px] font-semibold text-ink">Offers in this batch</h2>
          {offers.length === 0 ? (
            <p className="text-[14px] text-muted-ink">This batch was undone.</p>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full border-collapse text-left text-[14px]">
                <caption className="sr-only">Offers in batch</caption>
                <thead>
                  <tr className="border-b border-rule text-muted-ink">
                    <th className="py-2 pr-4 font-medium">Code</th>
                    <th className="py-2 pr-4 font-medium">Candidate</th>
                    <th className="py-2 pr-4 font-medium">Role</th>
                    <th className="py-2 pr-4 font-medium">CTC</th>
                    <th className="py-2 font-medium">Status</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-rule">
                  {offers.map((item) => (
                    <tr key={item.id}>
                      <td className="py-2.5 pr-4 font-mono">
                        <Link href={`/offers/${item.id}`} className="text-stamp underline">
                          {item.code}
                        </Link>
                      </td>
                      <td className="py-2.5 pr-4">
                        {item.candidateName} ({item.candidateEmail})
                      </td>
                      <td className="py-2.5 pr-4">{item.role}</td>
                      <td className="py-2.5 pr-4 tabular-nums">{formatInr(item.annualCtc)}</td>
                      <td className="py-2.5">{item.offerStatus}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </section>
      </main>
    </div>
  );
}
