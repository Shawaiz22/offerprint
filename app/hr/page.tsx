import { and, count, desc, eq, isNull } from "drizzle-orm";
import Link from "next/link";
import { redirect } from "next/navigation";
import { AppHeader } from "@/components/AppHeader";
import { formatInr, formatIstDate } from "@/lib/format";
import { can } from "@/lib/permissions";
import { requireSession } from "@/server/auth/guards";
import { getDb } from "@/server/db";
import { offer, offerBatch, verificationRequest } from "@/server/db/schema";
import { processDueBatches } from "@/server/offers/process-batches";

export default async function HrWorkspacePage() {
  const session = await requireSession();
  if (!session.organization || session.organization.type === "institution") {
    redirect("/dashboard");
  }

  await processDueBatches();

  const org = session.organization;
  const canIssue = can(session.membership, "issue_offers", session.sanctions);
  const canVerify = can(session.membership, "verify_offers", session.sanctions);
  const canCheck = can(session.membership, "check_candidates", session.sanctions);

  const db = getDb();
  const [queueCountRow] = await db
    .select({ value: count() })
    .from(verificationRequest)
    .where(and(eq(verificationRequest.orgId, org.id), eq(verificationRequest.status, "open")));

  const batches = await db
    .select()
    .from(offerBatch)
    .where(eq(offerBatch.orgId, org.id))
    .orderBy(desc(offerBatch.createdAt))
    .limit(5);

  const issuedOffers = await db
    .select()
    .from(offer)
    .where(and(eq(offer.orgId, org.id), isNull(offer.deletedAt)))
    .orderBy(desc(offer.createdAt))
    .limit(20);

  return (
    <div className="min-h-screen bg-paper text-ink">
      <AppHeader session={session} />
      <main id="main-content" className="mx-auto max-w-6xl space-y-6 px-4 py-8 sm:px-6">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div>
            <h1 className="text-[25px] font-semibold text-ink">HR portal</h1>
            <p className="text-[14px] text-muted-ink">{org.displayName}</p>
          </div>
          <div className="flex flex-wrap gap-2">
            {canIssue ? (
              <Link
                href="/hr/issue"
                className="inline-flex min-h-11 items-center rounded-[4px] bg-stamp px-4 py-2 text-[14px] font-medium text-white"
              >
                Issue an offer
              </Link>
            ) : null}
            {canVerify ? (
              <Link
                href="/hr/queue"
                className="inline-flex min-h-11 items-center rounded-[4px] border border-rule bg-sheet px-4 py-2 text-[14px] font-medium text-ink"
              >
                Verification queue ({Number(queueCountRow?.value ?? 0)})
              </Link>
            ) : null}
            {canCheck ? (
              <Link
                href="/hr/checks"
                className="inline-flex min-h-11 items-center rounded-[4px] border border-rule bg-sheet px-4 py-2 text-[14px] font-medium text-ink"
              >
                Candidate checks
              </Link>
            ) : null}
          </div>
        </div>

        <section className="rounded-[8px] border border-rule bg-sheet p-6">
          <h2 className="mb-3 text-[20px] font-semibold text-ink">Recent batches</h2>
          {batches.length === 0 ? (
            <p className="text-[14px] text-muted-ink">No offer batches issued yet.</p>
          ) : (
            <ul className="divide-y divide-rule text-[14px]">
              {batches.map((b) => (
                <li key={b.id} className="flex flex-wrap items-center justify-between gap-2 py-2.5">
                  <span>
                    {b.rowCount} offer{b.rowCount === 1 ? "" : "s"} · <strong>{b.status}</strong> ·{" "}
                    {formatIstDate(b.createdAt)}
                  </span>
                  <Link href={`/hr/batches/${b.id}`} className="text-stamp underline">
                    View batch
                  </Link>
                </li>
              ))}
            </ul>
          )}
        </section>

        <section className="rounded-[8px] border border-rule bg-sheet p-6">
          <h2 className="mb-3 text-[20px] font-semibold text-ink">Issued offers</h2>
          {issuedOffers.length === 0 ? (
            <p className="text-[14px] text-muted-ink">No offers issued yet.</p>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full border-collapse text-left text-[14px]">
                <caption className="sr-only">Organization issued offers</caption>
                <thead>
                  <tr className="border-b border-rule text-muted-ink">
                    <th className="py-2 pr-4 font-medium">Code</th>
                    <th className="py-2 pr-4 font-medium">Candidate</th>
                    <th className="py-2 pr-4 font-medium">Role</th>
                    <th className="py-2 pr-4 font-medium">CTC</th>
                    <th className="py-2 pr-4 font-medium">Offer status</th>
                    <th className="py-2 font-medium">Verification</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-rule">
                  {issuedOffers.map((item) => (
                    <tr key={item.id}>
                      <td className="py-2.5 pr-4 font-mono">
                        <Link href={`/offers/${item.id}`} className="text-stamp underline">
                          {item.code}
                        </Link>
                      </td>
                      <td className="py-2.5 pr-4">
                        {item.candidateName ?? "—"} ({item.candidateEmail ?? "—"})
                      </td>
                      <td className="py-2.5 pr-4">{item.role}</td>
                      <td className="py-2.5 pr-4 tabular-nums">{formatInr(item.annualCtc)}</td>
                      <td className="py-2.5 pr-4">{item.offerStatus}</td>
                      <td className="py-2.5">{item.verificationStatus}</td>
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
