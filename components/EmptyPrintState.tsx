import Link from "next/link";
import { buildPrintPaths } from "@/lib/print/build-print-paths";

interface EmptyPrintStateProps {
  title: string;
  description: string;
  ctaLabel?: string;
  ctaHref?: string;
}

const EMPTY_ARCS = buildPrintPaths("offerprint-empty-state");

/** Considered empty state with a muted print-motif mark and one clear next action. */
export function EmptyPrintState({
  title,
  description,
  ctaLabel,
  ctaHref,
}: EmptyPrintStateProps) {
  return (
    <div className="flex flex-col items-start gap-4 rounded-[8px] border border-rule bg-sheet p-6 sm:flex-row sm:items-center sm:justify-between">
      <div className="flex items-start gap-4">
        <svg
          width={52}
          height={52}
          viewBox="0 0 160 160"
          aria-hidden="true"
          className="mt-0.5 shrink-0 rounded-full opacity-55"
        >
          <circle
            cx="80"
            cy="80"
            r="78"
            fill="var(--paper)"
            stroke="var(--rule)"
            strokeWidth="2"
          />
          {EMPTY_ARCS.slice(0, 8).map((arc, idx) => (
            <path
              key={idx}
              d={arc.d}
              fill="none"
              stroke="var(--muted-ink)"
              strokeWidth="2.8"
              strokeLinecap="round"
              strokeDasharray="6 6"
            />
          ))}
        </svg>
        <div className="max-w-[60ch] space-y-1">
          <h3 className="text-[16px] font-semibold text-ink">{title}</h3>
          <p className="text-[14px] text-muted-ink">{description}</p>
        </div>
      </div>

      {ctaLabel && ctaHref ? (
        <Link
          href={ctaHref}
          className="inline-flex min-h-11 shrink-0 items-center rounded-[4px] bg-stamp px-4 py-2 text-[14px] font-medium text-white hover:opacity-95"
        >
          {ctaLabel}
        </Link>
      ) : null}
    </div>
  );
}
