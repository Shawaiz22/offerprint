import { and, eq, isNull } from "drizzle-orm";
import Link from "next/link";
import { notFound } from "next/navigation";
import { AppHeader } from "@/components/AppHeader";
import { CopyButton } from "@/components/CopyButton";
import { CandidateResponseSection, CompanyActionsSection } from "@/components/offers/OfferActionSections";
import { OfferSummarySection } from "@/components/offers/OfferSummarySection";
import { can } from "@/lib/permissions";
import { requireSession, type SessionContext } from "@/server/auth/guards";
import { getDb } from "@/server/db";
import { offer } from "@/server/db/schema";

export const instant = false;

function viewerRelation(session: SessionContext, row: typeof offer.$inferSelect) {
  return {
    isCandidateOwner:
      session.user.kind === "candidate" &&
      row.candidateUserId === session.user.id &&
      (row.sendAfter === null || row.sendAfter <= new Date()),
    isIssuerStaff: session.organization !== null && row.orgId === session.organization.id,
    isAdmin: session.user.kind === "platform_admin",
  };
}

export default async function OfferDetailPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const session = await requireSession();
  const { id } = await params;

  const db = getDb();
  const [row] = await db
    .select()
    .from(offer)
    .where(and(eq(offer.id, id), isNull(offer.deletedAt)))
    .limit(1);

  if (!row) {
    notFound();
  }

  const { isCandidateOwner, isIssuerStaff, isAdmin } = viewerRelation(session, row);
  if (!isCandidateOwner && !isIssuerStaff && !isAdmin) {
    notFound();
  }

  const canIssue = isIssuerStaff && can(session.membership, "issue_offers", session.sanctions);

  return (
    <div className="min-h-screen bg-paper text-ink">
      <AppHeader session={session} />
      <main id="main-content" className="mx-auto max-w-4xl space-y-6 px-4 py-8 sm:px-6">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <div className="flex flex-wrap items-center gap-2">
              <p className="font-mono text-[14px] text-muted-ink">{row.code}</p>
              <CopyButton value={row.code} label="Copy code" />
            </div>
            <h1 className="text-[25px] font-semibold text-ink">
              {row.issuerNameAtIssue} — {row.role}
            </h1>
          </div>
          <Link
            href={isCandidateOwner ? "/candidate" : "/hr"}
            className="text-[14px] text-stamp underline"
          >
            Back
          </Link>
        </div>

        <OfferSummarySection row={row} />
        {isCandidateOwner ? <CandidateResponseSection row={row} /> : null}
        {canIssue ? <CompanyActionsSection row={row} /> : null}
      </main>
    </div>
  );
}
