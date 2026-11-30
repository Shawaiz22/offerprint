import { OfferActionForm } from "@/components/offers/OfferActionForm";
import { submitCandidateFlag, submitCandidateStatus, submitCompanyStatus } from "@/app/offers/[id]/form-actions";

type OfferState = { id: string; offerStatus: string; joinedConfirmedAt: Date | null };

/** Candidate controls: accept or decline, confirm joining, or flag the offer as wrong. */
export function CandidateResponseSection({ row }: { row: OfferState }) {
  const status = (value: string, label: string, tone: "verified" | "neutral" | "primary") => (
    <OfferActionForm
      action={submitCandidateStatus}
      offerId={row.id}
      field={{ name: "actionType", value }}
      label={label}
      tone={tone}
    />
  );
  return (
    <section className="rounded-[8px] border border-rule bg-sheet p-6 space-y-4">
      <h2 className="text-[20px] font-semibold text-ink">Your response</h2>
      {row.offerStatus === "Offered" ? (
        <div className="flex flex-wrap gap-3">
          {status("Accepted", "Accept offer", "verified")}
          {status("Declined", "Decline offer", "neutral")}
        </div>
      ) : null}
      {row.offerStatus === "Joined" && !row.joinedConfirmedAt ? status("confirm_joined", "Confirm Joined", "primary") : null}
      <div className="flex flex-wrap gap-3 border-t border-rule pt-4">
        <OfferActionForm
          action={submitCandidateFlag}
          offerId={row.id}
          field={{ name: "flag", value: "not_me" }}
          label="Not me"
          tone="danger"
        />
        <OfferActionForm
          action={submitCandidateFlag}
          offerId={row.id}
          field={{ name: "flag", value: "details_wrong" }}
          label="Details look wrong"
          tone="warning"
        />
      </div>
    </section>
  );
}

/** Issuer controls: mark an accepted offer as joined, or withdraw it with a reason. */
export function CompanyActionsSection({ row }: { row: OfferState }) {
  return (
    <section className="rounded-[8px] border border-rule bg-sheet p-6 space-y-4">
      <h2 className="text-[20px] font-semibold text-ink">Company actions</h2>
      {row.offerStatus === "Accepted" ? (
        <OfferActionForm
          action={submitCompanyStatus}
          offerId={row.id}
          field={{ name: "targetStatus", value: "Joined" }}
          label="Mark Joined"
          tone="primary"
        />
      ) : null}
      {row.offerStatus !== "Withdrawn" ? (
        <form
          action={submitCompanyStatus}
          className="flex flex-wrap items-end gap-3 border-t border-rule pt-4"
        >
          <input type="hidden" name="offerId" value={row.id} />
          <input type="hidden" name="targetStatus" value="Withdrawn" />
          <div className="flex-1 min-w-[220px]">
            <label htmlFor="withdraw-reason" className="block text-[14px] font-medium text-ink">
              Withdrawal reason (required)
            </label>
            <input
              id="withdraw-reason"
              name="reason"
              type="text"
              required
              minLength={3}
              maxLength={300}
              placeholder="Issued in error"
              className="mt-1 block min-h-11 w-full rounded-[4px] border border-rule bg-sheet px-3 py-2 text-[14px]"
            />
          </div>
          <button
            type="submit"
            className="inline-flex min-h-11 items-center rounded-[4px] border border-rejected bg-sheet px-4 py-2 text-[14px] font-medium text-rejected"
          >
            Withdraw offer
          </button>
        </form>
      ) : null}
    </section>
  );
}
