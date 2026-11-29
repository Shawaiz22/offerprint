import Link from "next/link";
import { LandingBootPrint } from "@/components/LandingBootPrint";

export default function HomePage() {
  return (
    <div className="min-h-screen flex flex-col bg-paper text-ink">
      <header className="border-b border-rule bg-sheet">
        <div className="mx-auto flex max-w-5xl flex-wrap items-center justify-between gap-4 px-4 py-4 sm:px-6">
          <div className="flex items-center gap-3">
            <svg
              width="32"
              height="32"
              viewBox="0 0 64 64"
              aria-hidden="true"
              className="shrink-0"
            >
              <circle cx="32" cy="32" r="30" fill="#FFFFFF" stroke="#D6DBD6" strokeWidth="2" />
              <circle
                cx="32"
                cy="32"
                r="22"
                fill="none"
                stroke="#17212B"
                strokeWidth="2.5"
                strokeDasharray="48 16"
                strokeLinecap="round"
              />
              <circle
                cx="32"
                cy="32"
                r="15"
                fill="none"
                stroke="#1F4E9C"
                strokeWidth="2.5"
                strokeDasharray="32 14"
                strokeLinecap="round"
              />
              <circle
                cx="32"
                cy="32"
                r="8"
                fill="none"
                stroke="#17212B"
                strokeWidth="2.5"
                strokeDasharray="18 8"
                strokeLinecap="round"
              />
            </svg>
            <div>
              <Link
                href="/"
                className="inline-flex items-center text-[20px] font-semibold tracking-tight text-ink"
              >
                Offerprint
              </Link>
              <p className="text-[13px] text-muted-ink">Your offer&apos;s fingerprint.</p>
            </div>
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

      <main id="main-content" className="mx-auto w-full max-w-5xl flex-1 px-4 py-8 sm:px-6 sm:py-10">
        <div className="border-t-2 border-ink border-b border-b-rule bg-sheet px-5 py-4 rounded-b-[8px]">
          <h1 className="text-[32px] font-semibold leading-tight tracking-tight text-ink">
            Check an offer letter
          </h1>
          <p className="mt-2 max-w-[62ch] text-[16px] text-muted-ink">
            An offer is verified only when the company that issued it confirms it. The candidate
            decides who sees it.
          </p>
        </div>

        <div className="mt-6 grid grid-cols-1 items-start gap-6 lg:grid-cols-[minmax(0,1fr)_310px]">
          <div className="space-y-6">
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

            <section
              aria-labelledby="sample-letters-heading"
              className="rounded-[8px] border border-rule bg-sheet p-6"
            >
              <div className="flex items-center justify-between gap-2">
                <h2 id="sample-letters-heading" className="text-[16px] font-semibold text-ink">
                  Try with a sample letter
                </h2>
                <span className="rounded-[4px] border border-rule bg-paper px-2 py-0.5 text-[12px] font-medium text-muted-ink">
                  Demo data
                </span>
              </div>
              <p className="mt-1 text-[14px] text-muted-ink">
                Download a fictional sample letter and upload it as Riya to test verification
                checks.
              </p>
              <ul className="mt-4 grid grid-cols-1 gap-2 text-[14px] sm:grid-cols-3">
                <li>
                  <a
                    href="/demo-letters/nimbus-ledger-riya-genuine.pdf"
                    download
                    className="flex min-h-11 items-center justify-between rounded-[4px] border border-rule bg-paper px-3 py-2 font-medium text-stamp hover:bg-sheet"
                  >
                    <span>Genuine offer</span>
                    <span className="font-mono text-[12px] text-muted-ink">PDF</span>
                  </a>
                </li>
                <li>
                  <a
                    href="/demo-letters/nimbus-ledger-careers-scam.pdf"
                    download
                    className="flex min-h-11 items-center justify-between rounded-[4px] border border-rule bg-paper px-3 py-2 font-medium text-stamp hover:bg-sheet"
                  >
                    <span>Fee scam letter</span>
                    <span className="font-mono text-[12px] text-muted-ink">PDF</span>
                  </a>
                </li>
                <li>
                  <a
                    href="/demo-letters/tamarind-hidden-instructions.pdf"
                    download
                    className="flex min-h-11 items-center justify-between rounded-[4px] border border-rule bg-paper px-3 py-2 font-medium text-stamp hover:bg-sheet"
                  >
                    <span>Hidden AI text</span>
                    <span className="font-mono text-[12px] text-muted-ink">PDF</span>
                  </a>
                </li>
              </ul>
            </section>
          </div>

          <aside aria-label="Specimen Offerprint">
            <LandingBootPrint />
          </aside>
        </div>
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
