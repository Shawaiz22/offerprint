import Link from "next/link";
import { BatchCountdown } from "@/components/hr/BatchCountdown";
import { formatInr } from "@/lib/format";
import { sendBatchNowAction, undoBatchAction } from "@/server/actions/offers-batch";

type BatchOffer = {
  id: string;
  code: string;
  candidateName: string | null;
  candidateEmail: string | null;
  role: string;
  annualCtc: number;
  offerStatus: string;
};

const HEADINGS = ["Code", "Candidate", "Role", "CTC", "Status"];

/** Countdown with send-now and undo controls for a batch that has not gone out yet. */
export function ScheduledBatchControls({ batchId, sendAfterIso }: { batchId: string; sendAfterIso: string }) {
  return (
    <div className="flex flex-wrap items-center justify-between gap-4 rounded-[8px] border border-pending bg-sheet p-5">
      <div>
        <BatchCountdown sendAfterIso={sendAfterIso} />
        <p className="mt-1 text-[14px] text-muted-ink">Candidates cannot see these offers until the batch sends.</p>
      </div>
      <div className="flex flex-wrap gap-3">
        <form
          action={async (fd) => {
            "use server";
            await sendBatchNowAction(fd);
          }}
        >
          <input type="hidden" name="batchId" value={batchId} />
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
          <input type="hidden" name="batchId" value={batchId} />
          <button
            type="submit"
            className="inline-flex min-h-11 items-center rounded-[4px] border border-rejected bg-sheet px-4 py-2 text-[14px] font-medium text-rejected"
          >
            Undo batch
          </button>
        </form>
      </div>
    </div>
  );
}

/** Table of the offers in one batch, or a note when the batch was undone. */
export function BatchOffersSection({ offers }: { offers: BatchOffer[] }) {
  return (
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
                {HEADINGS.map((h) => (
                  <th key={h} scope="col" className="py-2 pr-4 font-medium">
                    {h}
                  </th>
                ))}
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
  );
}
