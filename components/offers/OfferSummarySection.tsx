import Link from "next/link";
import { OfferPrint, type OfferPrintStatus } from "@/components/OfferPrint";
import { formatInr, formatLpa } from "@/lib/format";

type SummaryOffer = {
  code: string;
  signature: string | null;
  fingerprint: string;
  candidateName: string | null;
  candidateEmail: string | null;
  offerStatus: string;
  verificationStatus: string;
  joinedConfirmedAt: Date | null;
  statusReason: string | null;
  annualCtc: number;
  annualFixed: number;
  annualVariable: number | null;
  offerDate: string;
  joiningDate: string | null;
  verifyToken: string;
  letterDocumentId: string | null;
};

function statusText(row: SummaryOffer): string {
  const waiting = row.offerStatus === "Joined" && !row.joinedConfirmedAt ? " (waiting for candidate)" : "";
  const reason = row.statusReason ? ` — ${row.statusReason}` : "";
  return `${row.offerStatus}${waiting}${reason}`;
}

/** Offer print, key facts and the letter download for the offer detail page. */
export function OfferSummarySection({ row }: { row: SummaryOffer }) {
  const printStatus = (row.offerStatus === "Withdrawn" ? "Withdrawn" : row.verificationStatus) as OfferPrintStatus;
  return (
    <section className="rounded-[8px] border border-rule bg-sheet p-6">
      <div className="flex flex-col items-start gap-6 sm:flex-row sm:items-center">
        <OfferPrint seed={row.signature || row.fingerprint} code={row.code} status={printStatus} size={160} />
        <dl className="grid flex-1 grid-cols-1 gap-3 text-[14px] sm:grid-cols-2">
          <div>
            <dt className="text-muted-ink">Issued to</dt>
            <dd className="font-medium text-ink">
              {row.candidateName ?? "—"} ({row.candidateEmail ?? "—"})
            </dd>
          </div>
          <div>
            <dt className="text-muted-ink">Offer status</dt>
            <dd className="font-medium text-ink">{statusText(row)}</dd>
          </div>
          <div>
            <dt className="text-muted-ink">Annual CTC</dt>
            <dd className="font-medium tabular-nums text-ink">
              {formatInr(row.annualCtc)} ({formatLpa(row.annualCtc)})
            </dd>
          </div>
          <div>
            <dt className="text-muted-ink">Fixed / Variable</dt>
            <dd className="tabular-nums text-ink">
              {formatInr(row.annualFixed)} / {formatInr(row.annualVariable ?? 0)}
            </dd>
          </div>
          <div>
            <dt className="text-muted-ink">Offer date / Joining</dt>
            <dd className="tabular-nums text-ink">
              {row.offerDate} / {row.joiningDate ?? "—"}
            </dd>
          </div>
          <div>
            <dt className="text-muted-ink">Public verify link</dt>
            <dd>
              <Link href={`/verify/${row.verifyToken}`} className="text-stamp underline">
                Open verify page
              </Link>
            </dd>
          </div>
        </dl>
      </div>
      {row.letterDocumentId ? (
        <div className="mt-4 border-t border-rule pt-4">
          <a
            href={`/api/documents/${row.letterDocumentId}`}
            target="_blank"
            rel="noreferrer"
            className="inline-flex min-h-11 items-center rounded-[4px] border border-rule bg-sheet px-4 py-2 text-[14px] font-medium text-stamp underline"
          >
            Download offer letter PDF
          </a>
        </div>
      ) : null}
    </section>
  );
}
