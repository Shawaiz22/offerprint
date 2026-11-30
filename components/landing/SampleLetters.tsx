const SAMPLES = [
  { href: "/demo-letters/nimbus-ledger-riya-genuine.pdf", label: "Genuine offer" },
  { href: "/demo-letters/nimbus-ledger-careers-scam.pdf", label: "Fee scam letter" },
  { href: "/demo-letters/tamarind-hidden-instructions.pdf", label: "Hidden AI text" },
];

/** Downloadable fictional letters so a visitor can try the checks, labelled as demo data. */
export function SampleLetters() {
  return (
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
        {SAMPLES.map((sample) => (
          <li key={sample.href}>
            <a
              href={sample.href}
              download
              className="flex min-h-11 items-center justify-between rounded-[4px] border border-rule bg-paper px-3 py-2 font-medium text-stamp hover:bg-sheet"
            >
              <span>{sample.label}</span>
              <span className="font-mono text-[12px] text-muted-ink">PDF</span>
            </a>
          </li>
        ))}
      </ul>
    </section>
  );
}
