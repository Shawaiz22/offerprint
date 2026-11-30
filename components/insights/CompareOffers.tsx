import { formatInr, formatLpa } from "@/lib/format";

type MyOffer = { id: string; issuerNameAtIssue: string; role: string; annualCtc: number };
export type RoleAggregate = {
  orgName: string;
  role: string;
  count: number;
  minCtc: number;
  maxCtc: number;
  medianCtc: number;
};

function positionPercent(ctc: number, match: RoleAggregate): number {
  if (match.maxCtc <= match.minCtc) {
    return 50;
  }
  const pct = Math.round(((ctc - match.minCtc) / (match.maxCtc - match.minCtc)) * 100);
  return Math.min(100, Math.max(0, pct));
}

function findAggregate(item: MyOffer, aggregates: RoleAggregate[]): RoleAggregate | undefined {
  return aggregates.find(
    (a) =>
      a.orgName.toLowerCase() === item.issuerNameAtIssue.toLowerCase() &&
      a.role.toLowerCase() === item.role.toLowerCase(),
  );
}

function CompareCard({ item, match }: { item: MyOffer; match: RoleAggregate | undefined }) {
  return (
    <div className="rounded-[4px] border border-rule bg-paper p-4 space-y-2 text-[14px]">
      <p className="font-semibold text-ink">
        {item.issuerNameAtIssue} — {item.role}
      </p>
      <p className="tabular-nums text-ink">
        Your CTC: {formatInr(item.annualCtc)} ({formatLpa(item.annualCtc)})
      </p>
      {match ? (
        <div className="space-y-1">
          <div className="h-2 w-full rounded-[4px] bg-rule">
            <div className="h-2 rounded-[4px] bg-stamp" style={{ width: `${positionPercent(item.annualCtc, match)}%` }} />
          </div>
          <p className="text-[12.8px] text-muted-ink tabular-nums">
            Verified range: {formatInr(match.minCtc)} – {formatInr(match.maxCtc)} (median {formatInr(match.medianCtc)},{" "}
            {match.count} offers)
          </p>
        </div>
      ) : (
        <p className="text-[12.8px] text-muted-ink">Fewer than 3 verified offers for this company and role.</p>
      )}
    </div>
  );
}

/** Places each of the candidate's own offers against the verified range for its company and role. */
export function CompareOffers({ offers, aggregates }: { offers: MyOffer[]; aggregates: RoleAggregate[] }) {
  return (
    <section aria-labelledby="compare-heading" className="rounded-[8px] border border-rule bg-sheet p-6 space-y-4">
      <h2 id="compare-heading" className="text-[20px] font-semibold text-ink">
        Compare your offers
      </h2>
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
        {offers.map((item) => (
          <CompareCard key={item.id} item={item} match={findAggregate(item, aggregates)} />
        ))}
      </div>
    </section>
  );
}
