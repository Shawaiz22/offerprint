import { buildPrintPaths } from "@/lib/print/build-print-paths";

interface PrintLoaderProps {
  step: string;
  size?: "sm" | "lg";
  seed?: string;
}

const LOADER_ARCS = buildPrintPaths("offerprint-forming-loader");

/** Signature forming-print loader for slow AI and verification actions. */
export function PrintLoader({ step, size = "lg", seed }: PrintLoaderProps) {
  const px = size === "lg" ? 140 : 48;
  const arcs = seed ? buildPrintPaths(seed) : LOADER_ARCS;

  return (
    <div
      className="flex flex-col items-center justify-center gap-3 rounded-[8px] border border-rule bg-sheet p-6 text-center"
      role="status"
      aria-live="polite"
    >
      <svg
        width={px}
        height={px}
        viewBox="0 0 160 160"
        aria-hidden="true"
        className="shrink-0 rounded-full"
      >
        <circle
          cx="80"
          cy="80"
          r="78"
          fill="var(--sheet)"
          stroke="var(--rule)"
          strokeWidth="1.5"
        />
        {arcs.map((arc, idx) => (
          <path
            key={`${arc.ringIndex}-${idx}`}
            d={arc.d}
            fill="none"
            stroke={arc.ringIndex % 3 === 0 ? "var(--stamp)" : "var(--ink)"}
            strokeWidth={size === "lg" ? 2.4 : 3.2}
            strokeLinecap="round"
            style={{
              transformOrigin: "80px 80px",
              animation: `print-forming-pulse 1400ms ease-in-out ${arc.ringIndex * 80}ms infinite`,
            }}
          />
        ))}
      </svg>
      <p className="text-[14px] font-medium text-ink">{step}</p>
    </div>
  );
}
