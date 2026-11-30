/** Public lookup form: offer code plus candidate email, sent to the verify page. */
export function VerifyOfferForm() {
  return (
    <section
      aria-labelledby="check-offer-heading"
      className="rounded-[8px] border border-rule bg-sheet p-6"
    >
      <div className="border-b border-rule pb-4">
        <h2 id="check-offer-heading" className="text-[20px] font-semibold text-ink">
          Verify by offer code or QR
        </h2>
        <p className="mt-1.5 text-[14px] text-muted-ink">
          Scan the QR code printed on the offer letter, or enter both the offer code and
          candidate email below. Public checks never show the candidate&apos;s name or
          salary.
        </p>
      </div>

      <form action="/verify" method="get" className="mt-5 space-y-4">
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          <div>
            <label htmlFor="offer-code" className="block text-[14px] font-medium text-ink">
              Offer code
            </label>
            <input
              id="offer-code"
              name="code"
              type="text"
              required
              placeholder="OP-2026-000042"
              autoComplete="off"
              aria-describedby="offer-code-hint"
              className="mt-1.5 block min-h-11 w-full rounded-[4px] border border-rule bg-sheet px-3 py-2 font-mono text-[14px] text-ink placeholder:text-muted-ink"
            />
            <p id="offer-code-hint" className="mt-1 text-[12.8px] text-muted-ink">
              Printed at the top of the letter.
            </p>
          </div>

          <div>
            <label
              htmlFor="candidate-email"
              className="block text-[14px] font-medium text-ink"
            >
              Candidate email
            </label>
            <input
              id="candidate-email"
              name="email"
              type="email"
              required
              placeholder="candidate@example.com"
              autoComplete="email"
              aria-describedby="candidate-email-hint"
              className="mt-1.5 block min-h-11 w-full rounded-[4px] border border-rule bg-sheet px-3 py-2 text-[14px] text-ink placeholder:text-muted-ink"
            />
            <p id="candidate-email-hint" className="mt-1 text-[12.8px] text-muted-ink">
              Code alone never reveals an offer.
            </p>
          </div>
        </div>

        <div className="pt-1">
          <button
            type="submit"
            className="inline-flex min-h-11 items-center rounded-[4px] bg-stamp px-5 py-2.5 text-[14px] font-medium text-white hover:opacity-95"
          >
            Check this letter
          </button>
        </div>
      </form>
    </section>
  );
}
