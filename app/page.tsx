import Link from "next/link";

export default function HomePage() {
  return (
    <div className="min-h-screen flex flex-col bg-paper text-ink">
      <header className="border-b border-rule bg-sheet">
        <div className="mx-auto flex max-w-5xl flex-wrap items-center justify-between gap-4 px-4 py-4 sm:px-6">
          <div>
            <Link
              href="/"
              className="inline-flex min-h-11 items-center text-[20px] font-semibold tracking-tight text-ink"
            >
              Offerprint
            </Link>
            <p className="text-[14px] text-muted-ink">Your offer&apos;s fingerprint.</p>
          </div>

          <nav aria-label="Account navigation" className="flex flex-wrap items-center gap-2 sm:gap-3">
            <Link
              href="/login"
              className="inline-flex min-h-11 items-center rounded-[4px] border border-rule bg-sheet px-4 py-2 text-[14px] font-medium text-ink hover:bg-paper"
            >
              Log in
            </Link>
            <Link
              href="/signup"
              className="inline-flex min-h-11 items-center rounded-[4px] bg-stamp px-4 py-2 text-[14px] font-medium text-white hover:opacity-95"
            >
              Sign up
            </Link>
            <Link
              href="/register-company"
              className="inline-flex min-h-11 items-center rounded-[4px] border border-rule bg-sheet px-4 py-2 text-[14px] font-medium text-ink hover:bg-paper"
            >
              Register your company
            </Link>
          </nav>
        </div>
      </header>

      <main id="main-content" className="mx-auto w-full max-w-5xl flex-1 px-4 py-8 sm:px-6 sm:py-12">
        <div className="max-w-2xl">
          <h1 className="text-[32px] font-semibold leading-tight text-ink">
            Check an offer letter
          </h1>
          <p className="mt-3 text-[16px] text-muted-ink">
            An offer is verified only when the company that issued it confirms it. The candidate
            decides who sees it.
          </p>
        </div>

        <section
          aria-labelledby="check-offer-heading"
          className="mt-8 max-w-2xl rounded-[8px] border border-rule bg-sheet p-6"
        >
          <h2 id="check-offer-heading" className="text-[20px] font-semibold text-ink">
            Verify by offer code or QR
          </h2>
          <p className="mt-2 text-[14px] text-muted-ink">
            Scan the QR code printed on the offer letter, or enter the offer code and candidate
            email below. Public checks never show the candidate&apos;s name or salary.
          </p>

          <form action="/verify" method="get" className="mt-6 space-y-4">
            <div>
              <label htmlFor="offer-code" className="block text-[14px] font-medium text-ink">
                Offer code
              </label>
              <input
                id="offer-code"
                name="code"
                type="text"
                placeholder="OP-2026-000042"
                autoComplete="off"
                className="mt-1.5 block min-h-11 w-full rounded-[4px] border border-rule bg-sheet px-3 py-2 font-mono text-[14px] text-ink placeholder:text-muted-ink"
              />
            </div>

            <div>
              <label htmlFor="candidate-email" className="block text-[14px] font-medium text-ink">
                Candidate email
              </label>
              <input
                id="candidate-email"
                name="email"
                type="email"
                placeholder="candidate@example.com"
                autoComplete="email"
                className="mt-1.5 block min-h-11 w-full rounded-[4px] border border-rule bg-sheet px-3 py-2 text-[14px] text-ink placeholder:text-muted-ink"
              />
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

        <section
          aria-labelledby="sample-letters-heading"
          className="mt-6 max-w-2xl rounded-[8px] border border-rule bg-sheet p-6"
        >
          <div className="flex items-center justify-between gap-2">
            <h2 id="sample-letters-heading" className="text-[16px] font-semibold text-ink">
              Try with a sample letter
            </h2>
            <span className="rounded-[4px] border border-rule bg-paper px-2 py-0.5 text-[12px] text-muted-ink">
              Demo data
            </span>
          </div>
          <p className="mt-1 text-[14px] text-muted-ink">
            Download a fictional sample letter and upload it as Riya to test verification checks.
          </p>
          <ul className="mt-3 flex flex-wrap gap-3 text-[14px]">
            <li>
              <a
                href="/demo-letters/nimbus-ledger-riya-genuine.pdf"
                download
                className="text-stamp underline"
              >
                Genuine offer (PDF)
              </a>
            </li>
            <li>
              <a
                href="/demo-letters/nimbus-ledger-careers-scam.pdf"
                download
                className="text-stamp underline"
              >
                Fee scam letter (PDF)
              </a>
            </li>
            <li>
              <a
                href="/demo-letters/tamarind-hidden-instructions.pdf"
                download
                className="text-stamp underline"
              >
                Hidden AI instructions (PDF)
              </a>
            </li>
          </ul>
        </section>
      </main>

      <footer className="border-t border-rule bg-sheet">
        <div className="mx-auto flex max-w-5xl flex-wrap items-center justify-between gap-4 px-4 py-4 text-[12.8px] text-muted-ink sm:px-6">
          <p>Offerprint — Transparent recruitment offer verification.</p>
          <p>Code proves what doesn&apos;t match. Only a person decides what&apos;s fraud.</p>
        </div>
      </footer>
    </div>
  );
}
