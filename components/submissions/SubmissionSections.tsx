import { OfferPrint, type OfferPrintStatus } from "@/components/OfferPrint";
import type { ExplanationOutput } from "@/lib/ai/schemas";
import { formatInr, formatLpa } from "@/lib/format";
import { inviteHrForSubmissionAction, retryExplanationAction } from "@/server/actions/submissions";

type ResultOffer = {
  code: string;
  signature: string | null;
  fingerprint: string;
  verificationStatus: string;
  annualCtc: number;
  issuerDomain: string;
  issuerNameAtIssue: string;
};
type PendingRequest = {
  orgId: string | null;
  reminderCount: number;
  domain: string;
  invitedHrEmail: string | null;
};

/** Alert shown when checks or red flags point to a recruitment scam. */
export function ScamWarning() {
  return (
    <div role="alert" className="rounded-[8px] border border-rejected bg-sheet p-5 text-[14px] text-ink">
      <p className="font-semibold text-rejected">Signs of a recruitment scam</p>
      <p className="mt-1">
        This letter has signs of a recruitment scam. Never pay any fee for a job offer. Check with the company through
        its official website.
      </p>
    </div>
  );
}

function pendingNote(off: ResultOffer, vr: PendingRequest): string {
  return vr.orgId
    ? `Waiting for ${off.issuerNameAtIssue} to confirm (${vr.reminderCount} reminders sent).`
    : "Issuer not on Offerprint yet. Request is waiting under this domain.";
}

/** Offer print with CTC, issuer domain and the waiting-for-issuer note when pending. */
export function ResultSummary({ off, vr }: { off: ResultOffer; vr: PendingRequest | undefined }) {
  return (
    <section className="rounded-[8px] border border-rule bg-sheet p-6">
      <div className="flex flex-col items-start gap-6 sm:flex-row sm:items-center">
        <OfferPrint
          seed={off.signature || off.fingerprint}
          code={off.code}
          status={off.verificationStatus as OfferPrintStatus}
          size={160}
          animate
        />
        <div className="space-y-1 text-[14px]">
          <p className="font-medium text-ink">
            CTC: <span className="tabular-nums">{formatInr(off.annualCtc)}</span> ({formatLpa(off.annualCtc)})
          </p>
          <p className="text-muted-ink">Issuer domain: {off.issuerDomain}</p>
          {vr && off.verificationStatus === "Pending Verification" ? (
            <p className="text-pending">{pendingNote(off, vr)}</p>
          ) : null}
        </div>
      </div>
    </section>
  );
}

/** AI explanation as plain text, or a retry button when the explanation call failed. */
export function ExplanationSection({
  explanation,
  submissionId,
}: {
  explanation: ExplanationOutput | null;
  submissionId: string;
}) {
  return (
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
          <p className="text-muted-ink">Explaining the result failed. Try again in a minute.</p>
          <form
            action={async (fd) => {
              "use server";
              await retryExplanationAction(fd);
            }}
          >
            <input type="hidden" name="submissionId" value={submissionId} />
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
  );
}

/** Lets the candidate invite the issuer's HR contact when the company is not on Offerprint yet. */
export function InviteHrSection({ vr, submissionId }: { vr: PendingRequest; submissionId: string }) {
  return (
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
        className="mt-3 flex flex-wrap items-end gap-3"
      >
        <input type="hidden" name="submissionId" value={submissionId} />
        <div className="min-w-[220px] flex-1">
          <label htmlFor="hr-email" className="block text-[14px] font-medium text-ink">
            HR contact email
          </label>
          <input
            id="hr-email"
            name="hrEmail"
            type="email"
            required
            defaultValue={vr.invitedHrEmail ?? ""}
            placeholder={`hr@${vr.domain}`}
            className="mt-1 block min-h-11 w-full rounded-[4px] border border-rule px-3 py-2 text-[14px]"
          />
        </div>
        <button
          type="submit"
          className="inline-flex min-h-11 items-center rounded-[4px] bg-stamp px-4 py-2 text-[14px] font-medium text-white"
        >
          Send invite
        </button>
      </form>
    </section>
  );
}
