import { and, eq } from "drizzle-orm";
import Link from "next/link";
import { notFound } from "next/navigation";
import { AppHeader } from "@/components/AppHeader";
import { OfferPrint, type OfferPrintStatus } from "@/components/OfferPrint";
import { OfferReceipt } from "@/components/OfferReceipt";
import type { OfferLetterExtraction, ExplanationOutput } from "@/lib/ai/schemas";
import { hasScamWarning, type OfferCheckItem } from "@/lib/checks/run-checks";
import { formatInr, formatLpa } from "@/lib/format";
import { inviteHrForSubmissionAction, retryExplanationAction } from "@/server/actions/submissions";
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

        {showScamWarning ? (
          <div
            role="alert"
            className="rounded-[8px] border border-rejected bg-sheet p-5 text-[14px] text-ink"
          >
            <p className="font-semibold text-rejected">Signs of a recruitment scam</p>
            <p className="mt-1">
              This letter has signs of a recruitment scam. Never pay any fee for a job offer. Check
              with the company through its official website.
            </p>
          </div>
        ) : null}

        <section className="rounded-[8px] border border-rule bg-sheet p-6">
          <div className="flex flex-col items-start gap-6 sm:flex-row sm:items-center">
            <OfferPrint
              seed={row.off.signature || row.off.fingerprint}
              code={row.off.code}
              status={row.off.verificationStatus as OfferPrintStatus}
              size={160}
              animate
            />
            <div className="space-y-1 text-[14px]">
              <p className="font-medium text-ink">
                CTC: <span className="tabular-nums">{formatInr(row.off.annualCtc)}</span> (
                {formatLpa(row.off.annualCtc)})
              </p>
              <p className="text-muted-ink">Issuer domain: {row.off.issuerDomain}</p>
              {vr && row.off.verificationStatus === "Pending Verification" ? (
                <p className="text-pending">
                  {vr.orgId
                    ? `Waiting for ${row.off.issuerNameAtIssue} to confirm (${vr.reminderCount} reminders sent).`
                    : "Issuer not on Offerprint yet. Request is waiting under this domain."}
                </p>
              ) : null}
            </div>
          </div>
        </section>

        <section aria-labelledby="ai-explain-heading" className="rounded-[8px] border border-rule bg-sheet p-6">
          <h2 id="ai-explain-heading" className="text-[20px] font-semibold text-ink">
            Plain-English summary
          </h2>
          {explanation ? (
            <div className="mt-3 space-y-2 text-[14px]">
              <p className="font-semibold text-ink">{explanation.headline}</p>
              <p className="text-ink">{explanation.explanation}</p>
              {explanation.nextSteps.length > 0 ? (
                <ul className="list-disc pl-5 text-muted-ink">
                  {explanation.nextSteps.map((step, i) => (
                    <li key={i}>{step}</li>
                  ))}
                </ul>
              ) : null}
            </div>
          ) : (
            <div className="mt-3 space-y-3 text-[14px]">
              <p className="text-muted-ink">
                Explaining the result failed. Try again in a minute.
              </p>
              <form
                action={async (fd) => {
                  "use server";
                  await retryExplanationAction(fd);
                }}
              >
                <input type="hidden" name="submissionId" value={row.sub.id} />
                <button
                  type="submit"
                  className="inline-flex min-h-11 items-center rounded-[4px] border border-rule bg-sheet px-4 py-2 text-[14px] font-medium text-stamp"
                >
                  Retry explanation
                </button>
              </form>
            </div>
          )}
        </section>

        {vr && !vr.orgId && row.off.verificationStatus === "Pending Verification" ? (
          <section className="rounded-[8px] border border-rule bg-sheet p-6">
            <h2 className="text-[16px] font-semibold text-ink">Invite HR to verify</h2>
            <p className="mt-1 text-[14px] text-muted-ink">
              Enter the HR contact email for {vr.domain} to invite them to Offerprint.
            </p>
            <form
              action={async (fd) => {
                "use server";
                await inviteHrForSubmissionAction(null, fd);
              }}
              className="mt-3 flex flex-wrap gap-3"
            >
              <input type="hidden" name="submissionId" value={row.sub.id} />
              <input
                name="hrEmail"
                type="email"
                required
                defaultValue={vr.invitedHrEmail ?? ""}
                placeholder={`hr@${vr.domain}`}
                className="min-h-11 flex-1 rounded-[4px] border border-rule px-3 py-2 text-[14px]"
              />
              <button
                type="submit"
                className="inline-flex min-h-11 items-center rounded-[4px] bg-stamp px-4 py-2 text-[14px] font-medium text-white"
              >
                Send invite
              </button>
            </form>
          </section>
        ) : null}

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
