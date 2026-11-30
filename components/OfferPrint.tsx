import { buildPrintPaths } from "@/lib/print/build-print-paths";

export type OfferPrintStatus =
  | "Verified"
  | "Pending Verification"
  | "Rejected"
  | "Expired"
  | "Withdrawn";

const STROKE_COLOR: Record<OfferPrintStatus, string> = {
  Verified: "var(--ink)",
  "Pending Verification": "var(--pending)",
  Rejected: "var(--rejected)",
  Expired: "var(--expired)",
  Withdrawn: "var(--expired)",
};

const BADGE_CLASS: Record<OfferPrintStatus, string> = {
  Verified: "border-verified text-verified",
  "Pending Verification": "border-pending text-pending",
  Rejected: "border-rejected text-rejected",
  Expired: "border-expired text-expired",
  Withdrawn: "border-expired text-expired",
};

const BADGE_GLYPH: Record<OfferPrintStatus, string> = {
  Verified: "●",
  "Pending Verification": "◐",
  Rejected: "✕",
  Expired: "○",
  Withdrawn: "○",
};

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
            stroke={STROKE_COLOR[status]}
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
        className={`inline-flex items-center gap-1.5 rounded-[4px] border bg-sheet px-2.5 py-0.5 text-[12.8px] font-medium ${BADGE_CLASS[status]}`}
      >
        <span aria-hidden="true">
          {BADGE_GLYPH[status]}
        </span>
        <span>{status}</span>
      </span>
    </div>
  );
}
