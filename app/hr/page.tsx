import { and, count, desc, eq, isNull } from "drizzle-orm";
import Link from "next/link";
import { redirect } from "next/navigation";
import { AppHeader } from "@/components/AppHeader";
import { EmptyPrintState } from "@/components/EmptyPrintState";
import { PageHeader } from "@/components/PageHeader";
import { formatInr, formatIstDate } from "@/lib/format";
import { can } from "@/lib/permissions";
import { requireSession } from "@/server/auth/guards";
import { getDb } from "@/server/db";
import { offer, offerBatch, verificationRequest } from "@/server/db/schema";
import { processDueBatches } from "@/server/offers/process-batches";

export const instant = false;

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

  const openQueueCount = Number(queueCountRow?.value ?? 0);
  const acceptedCount = issuedOffers.filter(
    (o) => o.offerStatus === "Accepted" || o.offerStatus === "Joined",
  ).length;

  return (
    <div className="min-h-screen bg-paper text-ink">
      <AppHeader session={session} />
      <main id="main-content" className="mx-auto max-w-6xl space-y-6 px-4 py-8 sm:px-6">
        <PageHeader
          title="HR portal"
          subtitle={org.displayName}
          actions={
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
                <Link
                  href="/hr/queue"
                  className="inline-flex min-h-11 items-center rounded-[4px] border border-rule bg-sheet px-4 py-2 text-[14px] font-medium text-ink hover:bg-paper"
                >
                  Verification queue ({openQueueCount})
                </Link>
              ) : null}
              {canCheck ? (
                <Link
                  href="/hr/checks"
                  className="inline-flex min-h-11 items-center rounded-[4px] border border-rule bg-sheet px-4 py-2 text-[14px] font-medium text-ink hover:bg-paper"
                >
                  Candidate checks
                </Link>
              ) : null}
            </>
          }
        />

        <section aria-label="Summary" className="grid grid-cols-1 gap-4 sm:grid-cols-3">
          <div className="rounded-[8px] border border-rule bg-sheet p-4">
            <p className="text-[12.8px] text-muted-ink">Verification queue</p>
            <p className="mt-1 text-[25px] font-semibold tabular-nums text-ink">{openQueueCount}</p>
          </div>
          <div className="rounded-[8px] border border-rule bg-sheet p-4">
            <p className="text-[12.8px] text-muted-ink">Issued offers</p>
            <p className="mt-1 text-[25px] font-semibold tabular-nums text-ink">
              {issuedOffers.length}
            </p>
          </div>
          <div className="rounded-[8px] border border-rule bg-sheet p-4">
            <p className="text-[12.8px] text-muted-ink">Accepted or joined</p>
            <p className="mt-1 text-[25px] font-semibold tabular-nums text-verified">
              {acceptedCount}
            </p>
          </div>
        </section>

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
                    {b.rowCount} offer{b.rowCount === 1 ? "" : "s"} ·{" "}
                    <strong className="text-ink">{b.status}</strong> · {formatIstDate(b.createdAt)}
                  </span>
                  <Link href={`/hr/batches/${b.id}`} className="font-medium text-stamp underline">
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
                    <th className="px-3 py-2.5 font-medium">Code</th>
                    <th className="px-3 py-2.5 font-medium">Candidate</th>
                    <th className="px-3 py-2.5 font-medium">Role</th>
                    <th className="px-3 py-2.5 font-medium">CTC</th>
                    <th className="px-3 py-2.5 font-medium">Offer status</th>
                    <th className="px-3 py-2.5 font-medium">Verification</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-rule bg-sheet">
                  {issuedOffers.map((item) => (
                    <tr
                      key={item.id}
                      className="transition-colors duration-150 hover:bg-paper/70"
                    >
                      <td className="px-3 py-2.5 font-mono">
                        <Link href={`/offers/${item.id}`} className="text-stamp underline">
                          {item.code}
                        </Link>
                      </td>
                      <td className="px-3 py-2.5">
                        <span className="font-medium text-ink">{item.candidateName ?? "—"}</span>{" "}
                        <span className="text-[12.8px] text-muted-ink">
                          ({item.candidateEmail ?? "—"})
                        </span>
                      </td>
                      <td className="px-3 py-2.5">{item.role}</td>
                      <td className="px-3 py-2.5 tabular-nums">{formatInr(item.annualCtc)}</td>
                      <td className="px-3 py-2.5">{item.offerStatus}</td>
                      <td className="px-3 py-2.5">
                        <span
                          className={`inline-flex items-center gap-1.5 text-[12.8px] font-medium ${
                            item.verificationStatus === "Verified"
                              ? "text-verified"
                              : item.verificationStatus === "Rejected"
                                ? "text-rejected"
                                : "text-pending"
                          }`}
                        >
                          <span aria-hidden="true">
                            {item.verificationStatus === "Verified"
                              ? "●"
                              : item.verificationStatus === "Rejected"
                                ? "✕"
                                : "◐"}
                          </span>
                          <span>{item.verificationStatus}</span>
                        </span>
                      </td>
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
