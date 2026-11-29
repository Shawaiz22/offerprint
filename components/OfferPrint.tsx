import { buildPrintPaths } from "@/lib/print/build-print-paths";

export type OfferPrintStatus =
  | "Verified"
  | "Pending Verification"
  | "Rejected"
  | "Expired"
  | "Withdrawn";

interface OfferPrintProps {
  seed: string;
  code: string;
  status: OfferPrintStatus;
  size?: 56 | 160;
  animate?: boolean;
}

/** Renders the deterministic thumbprint SVG and paired text status badge for an offer. */
export function OfferPrint({
  seed,
  code,
  status,
  size = 56,
  animate = false,
}: OfferPrintProps) {
  const isRejected = status === "Rejected";
  const isPending = status === "Pending Verification";
  const isExpiredOrWithdrawn = status === "Expired" || status === "Withdrawn";
  const arcs = buildPrintPaths(seed, { rejected: isRejected });

  const strokeColor =
    status === "Verified"
      ? "var(--ink)"
      : isPending
        ? "var(--pending)"
        : isRejected
          ? "var(--rejected)"
          : "var(--expired)";

  const badgeClass =
    status === "Verified"
      ? "border-verified text-verified"
      : isPending
        ? "border-pending text-pending"
        : isRejected
          ? "border-rejected text-rejected"
          : "border-expired text-expired";

  return (
    <div className="inline-flex items-center gap-3">
      <svg
        width={size}
        height={size}
        viewBox="0 0 160 160"
        role="img"
        aria-label={`Offer print for ${code}, ${status}`}
        className={`shrink-0 rounded-full ${isExpiredOrWithdrawn ? "opacity-65" : ""}`}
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
            stroke={strokeColor}
            strokeWidth={size === 160 ? 2.2 : 2.8}
            strokeLinecap="round"
            strokeDasharray={isPending ? "5 5" : undefined}
            style={
              animate
                ? {
                    transformOrigin: "80px 80px",
                    animation: `print-ridge-reveal 600ms ease-out ${arc.ringIndex * 35}ms both`,
                  }
                : undefined
            }
          />
        ))}
        {isRejected ? (
          <line
            x1="28"
            y1="132"
            x2="132"
            y2="28"
            stroke="var(--rejected)"
            strokeWidth="3.5"
            strokeLinecap="round"
          />
        ) : null}
      </svg>

      <span
        className={`inline-flex items-center gap-1.5 rounded-[4px] border bg-sheet px-2.5 py-0.5 text-[12.8px] font-medium ${badgeClass}`}
      >
        <span aria-hidden="true">
          {status === "Verified"
            ? "●"
            : isPending
              ? "◐"
              : isRejected
                ? "✕"
                : "○"}
        </span>
        <span>{status}</span>
      </span>
    </div>
  );
}
