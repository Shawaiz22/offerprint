import { and, eq } from "drizzle-orm";
import Link from "next/link";
import { notFound } from "next/navigation";
import { AppHeader } from "@/components/AppHeader";
import { OfferReceipt } from "@/components/OfferReceipt";
import {
  ExplanationSection,
  InviteHrSection,
  ResultSummary,
  ScamWarning,
} from "@/components/submissions/SubmissionSections";
import type { OfferLetterExtraction, ExplanationOutput } from "@/lib/ai/schemas";
import { hasScamWarning, type OfferCheckItem } from "@/lib/checks/run-checks";
import { requireSession } from "@/server/auth/guards";
import { getDb } from "@/server/db";
import { offer, submission, verificationRequest } from "@/server/db/schema";

export const instant = false;

export default async function SubmissionResultPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const session = await requireSession();
  const { id } = await params;

  const db = getDb();
  const [row] = await db
    .select({ sub: submission, off: offer })
    .from(submission)
    .innerJoin(offer, eq(submission.offerId, offer.id))
    .where(and(eq(submission.id, id), eq(submission.uploaderUserId, session.user.id)))
    .limit(1);

  if (!row) {
    notFound();
  }

  const [vr] = await db
    .select()
    .from(verificationRequest)
    .where(eq(verificationRequest.submissionId, row.sub.id))
    .limit(1);

  const checks = (row.sub.checks as OfferCheckItem[]) ?? [];
  const fieldResults = (row.sub.fieldResults as Record<string, string>) ?? {};
  const extraction = row.sub.extracted as OfferLetterExtraction;
  const explanation = row.sub.explanation as ExplanationOutput | null;
  const showScamWarning = hasScamWarning(checks, extraction.redFlags ?? []);
  const needsHrInvite = vr && !vr.orgId && row.off.verificationStatus === "Pending Verification";

  return (
    <div className="min-h-screen bg-paper text-ink">
      <AppHeader session={session} />
      <main id="main-content" className="mx-auto max-w-4xl space-y-6 px-4 py-8 sm:px-6">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <p className="font-mono text-[14px] text-muted-ink">{row.off.code}</p>
            <h1 className="text-[25px] font-semibold text-ink">
              {row.off.issuerNameAtIssue} — {row.off.role}
            </h1>
          </div>
          <Link href="/candidate" className="text-[14px] text-stamp underline">
            Back to offers
          </Link>
        </div>

        {showScamWarning ? <ScamWarning /> : null}
        <ResultSummary off={row.off} vr={vr} />
        <ExplanationSection explanation={explanation} submissionId={row.sub.id} />
        {needsHrInvite ? <InviteHrSection vr={vr} submissionId={row.sub.id} /> : null}

        <section aria-labelledby="receipt-heading" className="rounded-[8px] border border-rule bg-sheet p-6">
          <h2 id="receipt-heading" className="mb-4 text-[20px] font-semibold text-ink">
            Verification receipt
          </h2>
          <OfferReceipt checks={checks} fieldResults={fieldResults} />
        </section>
      </main>
    </div>
  );
}
