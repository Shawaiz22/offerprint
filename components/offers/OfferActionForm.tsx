type Tone = "primary" | "verified" | "neutral" | "danger" | "warning";

const TONE_CLASS: Record<Tone, string> = {
  primary: "bg-stamp text-white",
  verified: "bg-verified text-white",
  neutral: "border border-rule bg-sheet text-ink",
  danger: "border border-rejected bg-sheet text-rejected",
  warning: "border border-pending bg-sheet text-pending",
};

/** One-button form that posts the offer id plus one fixed field to a status or flag action. */
export function OfferActionForm({
  action,
  offerId,
  field,
  label,
  tone,
}: {
  action: (formData: FormData) => Promise<void>;
  offerId: string;
  field: { name: string; value: string };
  label: string;
  tone: Tone;
}) {
  return (
    <form action={action}>
      <input type="hidden" name="offerId" value={offerId} />
      <input type="hidden" name={field.name} value={field.value} />
      <button
        type="submit"
        className={`inline-flex min-h-11 items-center rounded-[4px] px-4 py-2 text-[14px] font-medium ${TONE_CLASS[tone]}`}
      >
        {label}
      </button>
    </form>
  );
}
