import { and, eq, isNull } from "drizzle-orm";
import { AppHeader } from "@/components/AppHeader";
import { EmptyPrintState } from "@/components/EmptyPrintState";
import { PageHeader } from "@/components/PageHeader";
import { formatInr, formatLpa } from "@/lib/format";
import { requireSession } from "@/server/auth/guards";
import { getDb } from "@/server/db";
import { offer } from "@/server/db/schema";
import { getVerifiedRoleAggregates } from "@/server/queries/insights";

export const instant = false;

export default async function InsightsPage() {
  const session = await requireSession();
  const aggregates = await getVerifiedRoleAggregates();

  const db = getDb();
  const myOffers =
    session.user.kind === "candidate"
      ? await db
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

        {myOffers.length > 0 ? (
          <section aria-labelledby="compare-heading" className="rounded-[8px] border border-rule bg-sheet p-6 space-y-4">
            <h2 id="compare-heading" className="text-[20px] font-semibold text-ink">
              Compare your offers
            </h2>
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
              {myOffers.map((item) => {
                const match = aggregates.find(
                  (a) =>
                    a.orgName.toLowerCase() === item.issuerNameAtIssue.toLowerCase() &&
                    a.role.toLowerCase() === item.role.toLowerCase(),
                );
                const pct =
                  match && match.maxCtc > match.minCtc
                    ? Math.min(
                        100,
                        Math.max(
                          0,
                          Math.round(
                            ((item.annualCtc - match.minCtc) / (match.maxCtc - match.minCtc)) * 100,
                          ),
                        ),
                      )
                    : 50;

                return (
                  <div key={item.id} className="rounded-[4px] border border-rule bg-paper p-4 space-y-2 text-[14px]">
                    <p className="font-semibold text-ink">
                      {item.issuerNameAtIssue} — {item.role}
                    </p>
                    <p className="tabular-nums text-ink">
                      Your CTC: {formatInr(item.annualCtc)} ({formatLpa(item.annualCtc)})
                    </p>
                    {match ? (
                      <div className="space-y-1">
                        <div className="h-2 w-full rounded-[4px] bg-rule">
                          <div
                            className="h-2 rounded-[4px] bg-stamp"
                            style={{ width: `${pct}%` }}
                          />
                        </div>
                        <p className="text-[12.8px] text-muted-ink tabular-nums">
                          Verified range: {formatInr(match.minCtc)} – {formatInr(match.maxCtc)}{" "}
                          (median {formatInr(match.medianCtc)}, {match.count} offers)
                        </p>
                      </div>
                    ) : (
                      <p className="text-[12.8px] text-muted-ink">
                        Fewer than 3 verified offers for this company and role.
                      </p>
                    )}
                  </div>
                );
              })}
            </div>
          </section>
        ) : null}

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
                    <th className="px-3 py-2.5 font-medium">Company</th>
                    <th className="px-3 py-2.5 font-medium">Role</th>
                    <th className="px-3 py-2.5 font-medium">Offers</th>
                    <th className="px-3 py-2.5 font-medium">Min</th>
                    <th className="px-3 py-2.5 font-medium">Median</th>
                    <th className="px-3 py-2.5 font-medium">Max</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-rule bg-sheet">
                  {aggregates.map((row) => (
                    <tr
                      key={`${row.orgName}-${row.role}`}
                      className="transition-colors duration-150 hover:bg-paper/70"
                    >
                      <td className="px-3 py-2.5 font-medium">{row.orgName}</td>
                      <td className="px-3 py-2.5">{row.role}</td>
                      <td className="px-3 py-2.5 tabular-nums">{row.count}</td>
                      <td className="px-3 py-2.5 tabular-nums">{formatInr(row.minCtc)}</td>
                      <td className="px-3 py-2.5 tabular-nums font-medium">{formatInr(row.medianCtc)}</td>
                      <td className="px-3 py-2.5 tabular-nums">{formatInr(row.maxCtc)}</td>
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
