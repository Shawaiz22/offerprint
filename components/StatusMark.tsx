import type { OfferPrintStatus } from "@/components/OfferPrint";

/** Renders a consistent 14px print-motif status mark paired with status text. */
export function StatusMark({ status }: { status: OfferPrintStatus | string }) {
  const isVerified = status === "Verified";
  const isPending = status === "Pending Verification";
  const isRejected = status === "Rejected";

  const colorClass = isVerified
    ? "text-verified"
    : isPending
      ? "text-pending"
      : isRejected
        ? "text-rejected"
        : "text-expired";

  return (
    <span className={`inline-flex items-center gap-1.5 text-[12.8px] font-medium ${colorClass}`}>
      <svg width="14" height="14" viewBox="0 0 16 16" aria-hidden="true" className="shrink-0">
        <circle cx="8" cy="8" r="6.5" fill="none" stroke="currentColor" strokeWidth="1.4" strokeDasharray={isPending ? "2.5 2" : undefined} />
        {isVerified ? (
          <circle cx="8" cy="8" r="2.8" fill="currentColor" />
        ) : isRejected ? (
          <path d="M5 11L11 5" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" />
        ) : (
          <circle cx="8" cy="8" r="2.2" fill="none" stroke="currentColor" strokeWidth="1.3" />
        )}
      </svg>
      <span>{status}</span>
    </span>
  );
}
