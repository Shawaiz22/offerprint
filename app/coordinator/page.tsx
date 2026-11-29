import { and, eq, inArray, isNull, like } from "drizzle-orm";
import { redirect } from "next/navigation";
import { AppHeader } from "@/components/AppHeader";
import { EmptyPrintState } from "@/components/EmptyPrintState";
import { PageHeader } from "@/components/PageHeader";
import { StatusMark } from "@/components/StatusMark";
import { K_ANONYMITY_MIN } from "@/lib/constants";
import { formatInr } from "@/lib/format";
import { computeCompensationRange, filterKAnonymousGroups } from "@/lib/insights/k-anonymity";
import { can } from "@/lib/permissions";
import { requireSession } from "@/server/auth/guards";
import { getDb } from "@/server/db";
import { offer, user, userEmail } from "@/server/db/schema";

export const instant = false;

export default async function CoordinatorWorkspacePage() {
  const session = await requireSession();
  if (
    !session.organization ||
    session.organization.type !== "institution" ||
    !can(session.membership, "view_placements", session.sanctions)
  ) {
    redirect("/dashboard");
  }

  const inst = session.organization;
  const db = getDb();

  const linkedStudents = await db
    .select({
      userId: userEmail.userId,
      studentName: user.name,
      collegeEmail: userEmail.email,
    })
    .from(userEmail)
    .innerJoin(user, eq(userEmail.userId, user.id))
    .where(and(like(userEmail.email, `%@${inst.primaryDomain}`), isNull(user.deletedAt)));

  const studentIds = [...new Set(linkedStudents.map((s) => s.userId))];
  const studentOffers =
    studentIds.length > 0
      ? await db
          .select({
            id: offer.id,
            candidateUserId: offer.candidateUserId,
            issuerNameAtIssue: offer.issuerNameAtIssue,
            role: offer.role,
            offerStatus: offer.offerStatus,
            verificationStatus: offer.verificationStatus,
            statusReason: offer.statusReason,
            annualCtc: offer.annualCtc,
          })
          .from(offer)
          .where(and(inArray(offer.candidateUserId, studentIds), isNull(offer.deletedAt)))
      : [];

  const withdrawnAlerts = studentOffers.filter((o) => o.offerStatus === "Withdrawn");

  const byRole = new Map<string, number[]>();
  for (const o of studentOffers) {
    if (o.verificationStatus === "Verified") {
      const list = byRole.get(o.role) ?? [];
      list.push(o.annualCtc);
      byRole.set(o.role, list);
    }
  }
  const roleAggregates = filterKAnonymousGroups(
    [...byRole.entries()].map(([role, ctcs]) => ({ role, ctcs, count: ctcs.length })),
    K_ANONYMITY_MIN,
  ).map((g) => ({
    role: g.role,
    range: computeCompensationRange(g.ctcs),
  }));

  return (
    <div className="min-h-screen bg-paper text-ink">
      <AppHeader session={session} />
      <main id="main-content" className="mx-auto max-w-5xl space-y-6 px-4 py-8 sm:px-6">
        <PageHeader
          title="Placement cell register"
          subtitle={`${inst.displayName} — Student offer statuses and companies only (individual salaries are never shown).`}
          meta={inst.primaryDomain}
        />

        {withdrawnAlerts.length > 0 ? (
          <section
            aria-labelledby="withdrawn-alerts-heading"
            className="rounded-[8px] border border-rejected bg-sheet p-5"
          >
            <h2 id="withdrawn-alerts-heading" className="text-[16px] font-semibold text-rejected">
              Withdrawn offer alerts ({withdrawnAlerts.length})
            </h2>
            <ul className="mt-2 space-y-1 text-[14px]">
              {withdrawnAlerts.map((w) => (
                <li key={w.id}>
                  {w.issuerNameAtIssue} ({w.role}) — {w.statusReason ?? "Withdrawn"}
                </li>
              ))}
            </ul>
          </section>
        ) : null}

        <section className="rounded-[8px] border border-rule bg-sheet p-6">
          <h2 className="mb-3 text-[20px] font-semibold text-ink">
            Linked students ({linkedStudents.length})
          </h2>
          {linkedStudents.length === 0 ? (
            <EmptyPrintState
              title="No linked students yet"
              description={`Students appear here when they verify an @${inst.primaryDomain} email on their Offerprint account.`}
            />
          ) : (
            <div className="overflow-x-auto rounded-[4px] border border-rule">
              <table className="w-full border-collapse text-left text-[14px]">
                <caption className="sr-only">Student placement statuses</caption>
                <thead className="sticky top-0 z-10 bg-paper text-muted-ink">
                  <tr className="border-b border-rule">
                    <th className="px-3 py-2.5 font-medium">Student</th>
                    <th className="px-3 py-2.5 font-medium">College email</th>
                    <th className="px-3 py-2.5 font-medium">Company</th>
                    <th className="px-3 py-2.5 font-medium">Offer status</th>
                    <th className="px-3 py-2.5 font-medium">Verification</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-rule bg-sheet">
                  {linkedStudents.map((s) => {
                    const offersForStudent = studentOffers.filter(
                      (o) => o.candidateUserId === s.userId,
                    );
                    if (offersForStudent.length === 0) {
                      return (
                        <tr key={s.userId} className="transition-colors duration-150 hover:bg-paper/70">
                          <td className="px-3 py-2.5 font-medium">{s.studentName}</td>
                          <td className="px-3 py-2.5">{s.collegeEmail}</td>
                          <td className="px-3 py-2.5 text-muted-ink">—</td>
                          <td className="px-3 py-2.5 text-muted-ink">Not placed yet</td>
                          <td className="px-3 py-2.5 text-muted-ink">—</td>
                        </tr>
                      );
                    }
                    return offersForStudent.map((o) => (
                      <tr key={o.id} className="transition-colors duration-150 hover:bg-paper/70">
                        <td className="px-3 py-2.5 font-medium">{s.studentName}</td>
                        <td className="px-3 py-2.5">{s.collegeEmail}</td>
                        <td className="px-3 py-2.5">{o.issuerNameAtIssue}</td>
                        <td className="px-3 py-2.5">{o.offerStatus}</td>
                        <td className="px-3 py-2.5">
                          <StatusMark status={o.verificationStatus} />
                        </td>
                      </tr>
                    ));
                  })}
                </tbody>
              </table>
            </div>
          )}
        </section>

        <section className="rounded-[8px] border border-rule bg-sheet p-6">
          <h2 className="mb-3 text-[20px] font-semibold text-ink">
            Campus CTC aggregates (3+ offers)
          </h2>
          {roleAggregates.length === 0 ? (
            <p className="text-[14px] text-muted-ink">
              Fewer than 3 verified offers in any single role so far.
            </p>
          ) : (
            <ul className="divide-y divide-rule text-[14px]">
              {roleAggregates.map((item) => (
                <li key={item.role} className="flex flex-wrap justify-between gap-2 py-2.5">
                  <span className="font-medium">{item.role}</span>
                  {item.range ? (
                    <span className="tabular-nums text-muted-ink">
                      {formatInr(item.range.min)} – {formatInr(item.range.max)} (median{" "}
                      {formatInr(item.range.median)}, {item.range.count} offers)
                    </span>
                  ) : null}
                </li>
              ))}
            </ul>
          )}
        </section>
      </main>
    </div>
  );
}
