import Link from "next/link";
import { EmptyPrintState } from "@/components/EmptyPrintState";
import { StatusMark } from "@/components/StatusMark";
import { formatInr, formatIstDate } from "@/lib/format";

type BatchRow = { id: string; rowCount: number; status: string; createdAt: Date };
type IssuedOffer = {
  id: string;
  code: string;
  candidateName: string | null;
  candidateEmail: string | null;
  role: string;
  annualCtc: number;
  offerStatus: string;
  verificationStatus: string;
};

const SECONDARY_LINK =
  "inline-flex min-h-11 items-center rounded-[4px] border border-rule bg-sheet px-4 py-2 text-[14px] font-medium text-ink hover:bg-paper";
const CELL = "px-3 py-2.5";
const HEADINGS = ["Code", "Candidate", "Role", "CTC", "Offer status", "Verification"];

/** Header buttons for the HR portal, shown according to the member's permissions. */
export function HrActions({
  canIssue,
  canVerify,
  canCheck,
  openQueueCount,
}: {
  canIssue: boolean;
  canVerify: boolean;
  canCheck: boolean;
  openQueueCount: number;
}) {
  return (
    <>
      {canIssue ? (
        <Link
          href="/hr/issue"
          className="inline-flex min-h-11 items-center rounded-[4px] bg-stamp px-4 py-2 text-[14px] font-medium text-white hover:opacity-95"
        >
          Issue an offer
        </Link>
      ) : null}
      {canVerify ? (
        <Link href="/hr/queue" className={SECONDARY_LINK}>
          Verification queue ({openQueueCount})
        </Link>
      ) : null}
      {canCheck ? (
        <Link href="/hr/checks" className={SECONDARY_LINK}>
          Candidate checks
        </Link>
      ) : null}
    </>
  );
}

/** Last five offer batches with a link to each. */
export function RecentBatches({ batches, canIssue }: { batches: BatchRow[]; canIssue: boolean }) {
  return (
    <section className="rounded-[8px] border border-rule bg-sheet p-6">
      <h2 className="mb-3 text-[20px] font-semibold text-ink">Recent batches</h2>
      {batches.length === 0 ? (
        <EmptyPrintState
          title="No offer batches yet"
          description="Issue a single offer or upload a CSV batch to start signing letters."
          ctaLabel={canIssue ? "Issue an offer" : undefined}
          ctaHref={canIssue ? "/hr/issue" : undefined}
        />
      ) : (
        <ul className="divide-y divide-rule text-[14px]">
          {batches.map((b) => (
            <li
              key={b.id}
              className="flex flex-wrap items-center justify-between gap-2 py-3 transition-colors duration-150 hover:bg-paper/60"
            >
              <span className="tabular-nums">
                {b.rowCount} offer{b.rowCount === 1 ? "" : "s"} · <strong className="text-ink">{b.status}</strong> ·{" "}
                {formatIstDate(b.createdAt)}
              </span>
              <Link href={`/hr/batches/${b.id}`} className="font-medium text-stamp underline">
                View batch
              </Link>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}

/** Register of the organization's issued offers with code, candidate and status. */
export function IssuedOffersTable({ offers }: { offers: IssuedOffer[] }) {
  return (
    <section className="rounded-[8px] border border-rule bg-sheet p-6">
      <h2 className="mb-3 text-[20px] font-semibold text-ink">Issued offers</h2>
      {offers.length === 0 ? (
        <EmptyPrintState
          title="No issued offers yet"
          description="Issued offers appear here with their verification code and candidate status."
        />
      ) : (
        <div className="overflow-x-auto rounded-[4px] border border-rule">
          <table className="w-full border-collapse text-left text-[14px]">
            <caption className="sr-only">Organization issued offers</caption>
            <thead className="sticky top-0 z-10 bg-paper text-muted-ink">
              <tr className="border-b border-rule">
                {HEADINGS.map((h) => (
                  <th key={h} scope="col" className={`${CELL} font-medium`}>
                    {h}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody className="divide-y divide-rule bg-sheet">
              {offers.map((item) => (
                <tr key={item.id} className="transition-colors duration-150 hover:bg-paper/70">
                  <td className={`${CELL} font-mono`}>
                    <Link href={`/offers/${item.id}`} className="text-stamp underline">
                      {item.code}
                    </Link>
                  </td>
                  <td className={CELL}>
                    <span className="font-medium text-ink">{item.candidateName ?? "—"}</span>{" "}
                    <span className="text-[12.8px] text-muted-ink">({item.candidateEmail ?? "—"})</span>
                  </td>
                  <td className={CELL}>{item.role}</td>
                  <td className={`${CELL} tabular-nums`}>{formatInr(item.annualCtc)}</td>
                  <td className={CELL}>{item.offerStatus}</td>
                  <td className={CELL}>
                    <StatusMark status={item.verificationStatus} />
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </section>
  );
}
