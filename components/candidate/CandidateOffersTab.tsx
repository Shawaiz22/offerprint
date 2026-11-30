import Link from "next/link";
import { EmptyPrintState } from "@/components/EmptyPrintState";
import { OfferPrint, type OfferPrintStatus } from "@/components/OfferPrint";
import { formatInr } from "@/lib/format";

export type CandidateOfferRow = {
  id: string;
  code: string;
  signature: string | null;
  fingerprint: string;
  offerStatus: string;
  verificationStatus: string;
  issuerNameAtIssue: string;
  role: string;
  annualCtc: number;
};

function printStatus(item: CandidateOfferRow): OfferPrintStatus {
  return item.offerStatus === "Withdrawn" ? "Withdrawn" : (item.verificationStatus as OfferPrintStatus);
}

/** Offers tab of the candidate workspace: one card per offer, or the empty state. */
export function CandidateOffersTab({
  offers,
  offerToSubId,
  email,
}: {
  offers: CandidateOfferRow[];
  offerToSubId: Map<string, string>;
  email: string;
}) {
  if (offers.length === 0) {
    return (
      <EmptyPrintState
        title="No offers yet"
        description={`Upload a letter you received, or wait for a company to send one to ${email}.`}
        ctaLabel="Upload a letter"
        ctaHref="/candidate/upload"
      />
    );
  }
  return (
    <ul className="space-y-4">
      {offers.map((item) => {
        const subId = offerToSubId.get(item.id);
        const href = subId ? `/submissions/${subId}` : `/offers/${item.id}`;
        return (
          <li key={item.id} className="rounded-[8px] border border-rule bg-sheet p-5">
            <div className="flex flex-wrap items-center justify-between gap-4">
              <OfferPrint
                seed={item.signature || item.fingerprint}
                code={item.code}
                status={printStatus(item)}
                size={56}
              />
              <div className="flex-1 min-w-[200px]">
                <p className="text-[16px] font-semibold text-ink">
                  {item.issuerNameAtIssue} — {item.role}
                </p>
                <p className="text-[14px] text-muted-ink tabular-nums">
                  {formatInr(item.annualCtc)} · {item.offerStatus}
                </p>
              </div>
              <Link
                href={href}
                className="inline-flex min-h-11 items-center rounded-[4px] border border-rule bg-sheet px-4 py-2 text-[14px] font-medium text-stamp"
              >
                Open
              </Link>
            </div>
          </li>
        );
      })}
    </ul>
  );
}
