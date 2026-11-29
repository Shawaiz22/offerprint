import type { OfferCheckItem } from "@/lib/checks/run-checks";

interface OfferReceiptProps {
  checks: OfferCheckItem[];
  fieldResults: Record<string, string>;
}

const FIELD_LABELS: Record<string, string> = {
  issuerName: "Company",
  candidateName: "Candidate name",
  role: "Role",
  annualCtc: "Annual CTC",
  annualFixed: "Annual fixed",
  annualVariable: "Annual variable",
  offerDate: "Offer date",
  joiningDate: "Joining date",
};

/** Renders the stamped register receipt of proven, strong, and AI weak checks plus per-field verification. */
export function OfferReceipt({ checks, fieldResults }: OfferReceiptProps) {
  const passedCount = checks.filter((c) => c.passed).length;
  const reviewCount = checks.length - passedCount;

  const proven = checks.filter((c) => c.strength === "proven");
  const strong = checks.filter((c) => c.strength === "strong");
  const weak = checks.filter((c) => c.strength === "weak");

  const renderGroup = (title: string, items: OfferCheckItem[]) => {
    if (items.length === 0) return null;
    return (
      <div className="space-y-2">
        <h3 className="text-[14px] font-semibold text-ink">{title}</h3>
        <ul className="divide-y divide-rule rounded-[4px] border border-rule bg-paper">
          {items.map((item, idx) => (
            <li key={`${item.code}-${idx}`} className="flex items-start gap-2.5 px-3 py-2.5 text-[14px]">
              <span
                aria-hidden="true"
                className={`mt-0.5 inline-flex h-5 w-5 shrink-0 items-center justify-center rounded-full text-[12px] font-semibold text-white ${
                  item.passed
                    ? "bg-verified"
                    : item.strength === "weak"
                      ? "bg-pending"
                      : "bg-rejected"
                }`}
              >
                {item.passed ? "✓" : item.strength === "weak" ? "!" : "✕"}
              </span>
              <div>
                <p className="text-ink">{item.detail}</p>
                <p className="font-mono text-[11px] text-muted-ink">{item.code}</p>
              </div>
            </li>
          ))}
        </ul>
      </div>
    );
  };

  return (
    <div className="space-y-5">
      <p className="text-[14px] font-medium text-ink" aria-live="polite">
        {passedCount} of {checks.length} checks passed.{" "}
        {reviewCount > 0 ? `${reviewCount} need${reviewCount === 1 ? "s" : ""} review.` : ""}
      </p>

      {renderGroup("Proven", proven)}
      {renderGroup("Strong signals", strong)}
      {renderGroup("Suggestions from AI", weak)}

      <div>
        <h3 className="mb-2 text-[14px] font-semibold text-ink">Fields</h3>
        <div className="overflow-x-auto rounded-[4px] border border-rule">
          <table className="w-full border-collapse text-left text-[14px]">
            <caption className="sr-only">Per-field verification status</caption>
            <thead>
              <tr className="border-b border-rule bg-paper text-muted-ink">
                <th className="px-3 py-2 font-medium">Field</th>
                <th className="px-3 py-2 font-medium">Status</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-rule bg-sheet">
              {Object.entries(fieldResults).map(([key, status]) => (
                <tr key={key}>
                  <td className="px-3 py-2">{FIELD_LABELS[key] ?? key}</td>
                  <td className="px-3 py-2">
                    <span
                      className={
                        status === "verified"
                          ? "font-medium text-verified"
                          : status === "mismatch"
                            ? "font-medium text-rejected"
                            : "text-muted-ink"
                      }
                    >
                      {status === "verified"
                        ? "Verified"
                        : status === "mismatch"
                          ? "Mismatch"
                          : "Claimed by candidate"}
                    </span>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}
