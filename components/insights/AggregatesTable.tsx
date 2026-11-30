import { EmptyPrintState } from "@/components/EmptyPrintState";
import type { RoleAggregate } from "@/components/insights/CompareOffers";
import { formatInr } from "@/lib/format";

const CELL = "px-3 py-2.5";
const HEADINGS = ["Company", "Role", "Offers", "Min", "Median", "Max"];

/** Verified compensation ranges per company and role, or an empty state. */
export function AggregatesTable({ aggregates }: { aggregates: RoleAggregate[] }) {
  return (
    <section aria-labelledby="agg-heading" className="rounded-[8px] border border-rule bg-sheet p-6">
      <h2 id="agg-heading" className="mb-4 text-[20px] font-semibold text-ink">
        Verified offers by company and role
      </h2>
      {aggregates.length === 0 ? (
        <EmptyPrintState
          title="No aggregate ranges yet"
          description="Verified compensation ranges appear once at least 3 verified offers exist for a company and role."
        />
      ) : (
        <div className="overflow-x-auto rounded-[4px] border border-rule">
          <table className="w-full border-collapse text-left text-[14px]">
            <caption className="sr-only">Verified compensation aggregates</caption>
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
              {aggregates.map((row) => (
                <tr key={`${row.orgName}-${row.role}`} className="transition-colors duration-150 hover:bg-paper/70">
                  <td className={`${CELL} font-medium`}>{row.orgName}</td>
                  <td className={CELL}>{row.role}</td>
                  <td className={`${CELL} tabular-nums`}>{row.count}</td>
                  <td className={`${CELL} tabular-nums`}>{formatInr(row.minCtc)}</td>
                  <td className={`${CELL} tabular-nums font-medium`}>{formatInr(row.medianCtc)}</td>
                  <td className={`${CELL} tabular-nums`}>{formatInr(row.maxCtc)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </section>
  );
}
