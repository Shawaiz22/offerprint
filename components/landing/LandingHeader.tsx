import Link from "next/link";

/** Public site header with the logo mark and the login, signup and company links. */
export function LandingHeader() {
  return (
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
  );
}
