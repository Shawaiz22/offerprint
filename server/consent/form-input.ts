import { CONSENT_DEFAULT_DAYS, CONSENT_MAX_DAYS } from "@/lib/constants";
import { CONSENT_FIELDS, type ConsentField } from "@/lib/consent/fields";

/** Reads the repeated `fields` form entries, keeping only known consent field names. */
export function readConsentFields(formData: FormData): ConsentField[] {
  return formData
    .getAll("fields")
    .map(String)
    .filter((f): f is ConsentField => CONSENT_FIELDS.includes(f as ConsentField));
}

/** Reads the requested access length in days, falling back to the default and clamping to 1..CONSENT_MAX_DAYS. */
export function readConsentDays(formData: FormData): number {
  const daysRaw = Number(formData.get("days") ?? CONSENT_DEFAULT_DAYS);
  return Math.min(CONSENT_MAX_DAYS, Math.max(1, Number.isFinite(daysRaw) ? daysRaw : CONSENT_DEFAULT_DAYS));
}
