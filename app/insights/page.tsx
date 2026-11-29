import { and, eq, isNull } from "drizzle-orm";
import { AppHeader } from "@/components/AppHeader";
import { formatInr, formatLpa } from "@/lib/format";
import { requireSession } from "@/server/auth/guards";
import { getDb } from "@/server/db";
import { offer } from "@/server/db/schema";
import { getVerifiedRoleAggregates } from "@/server/queries/insights";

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
        <div>
          <h1 className="text-[25px] font-semibold text-ink">Transparency insights</h1>
          <p className="mt-1 text-[14px] text-muted-ink">
            Verified compensation ranges are shown only for groups with 3 or more offers.
          </p>
        </div>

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
            <p className="text-[14px] text-muted-ink">
              No groups with 3 or more verified offers yet.
            </p>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full border-collapse text-left text-[14px]">
                <caption className="sr-only">Verified compensation aggregates</caption>
                <thead>
                  <tr className="border-b border-rule text-muted-ink">
                    <th className="py-2 pr-4 font-medium">Company</th>
                    <th className="py-2 pr-4 font-medium">Role</th>
                    <th className="py-2 pr-4 font-medium">Offers</th>
                    <th className="py-2 pr-4 font-medium">Min</th>
                    <th className="py-2 pr-4 font-medium">Median</th>
                    <th className="py-2 font-medium">Max</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-rule">
                  {aggregates.map((row) => (
                    <tr key={`${row.orgName}-${row.role}`}>
                      <td className="py-2.5 pr-4 font-medium">{row.orgName}</td>
                      <td className="py-2.5 pr-4">{row.role}</td>
                      <td className="py-2.5 pr-4 tabular-nums">{row.count}</td>
                      <td className="py-2.5 pr-4 tabular-nums">{formatInr(row.minCtc)}</td>
                      <td className="py-2.5 pr-4 tabular-nums">{formatInr(row.medianCtc)}</td>
                      <td className="py-2.5 tabular-nums">{formatInr(row.maxCtc)}</td>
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
