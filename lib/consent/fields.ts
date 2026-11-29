export const CONSENT_FIELDS = [
  "company",
  "role",
  "location",
  "annual_ctc",
  "annual_fixed",
  "annual_variable",
  "offer_status",
  "verification_status",
  "offer_date",
  "joining_date",
] as const;

export type ConsentField = (typeof CONSENT_FIELDS)[number];

export const CONSENT_FIELD_LABELS: Record<ConsentField, string> = {
  company: "Company",
  role: "Role",
  location: "Location",
  annual_ctc: "Annual CTC",
  annual_fixed: "Annual fixed",
  annual_variable: "Annual variable",
  offer_status: "Offer status",
  verification_status: "Verification status",
  offer_date: "Offer date",
  joining_date: "Joining date",
};

export interface OfferForConsentProjection {
  issuerNameAtIssue: string;
  role: string;
  location: string | null;
  annualCtc: number;
  annualFixed: number;
  annualVariable: number | null;
  offerStatus: string;
  verificationStatus: string;
  offerDate: string;
  joiningDate: string | null;
}

/** Projects only the candidate-approved fields from an offer record. */
export function pickConsentedOfferFields(
  offer: OfferForConsentProjection,
  allowedFields: readonly string[],
): Partial<Record<ConsentField, string | number | null>> {
  const allowed = new Set(allowedFields);
  const out: Partial<Record<ConsentField, string | number | null>> = {};

  if (allowed.has("company")) out.company = offer.issuerNameAtIssue;
  if (allowed.has("role")) out.role = offer.role;
  if (allowed.has("location")) out.location = offer.location;
  if (allowed.has("annual_ctc")) out.annual_ctc = offer.annualCtc;
  if (allowed.has("annual_fixed")) out.annual_fixed = offer.annualFixed;
  if (allowed.has("annual_variable")) out.annual_variable = offer.annualVariable;
  if (allowed.has("offer_status")) out.offer_status = offer.offerStatus;
  if (allowed.has("verification_status")) out.verification_status = offer.verificationStatus;
  if (allowed.has("offer_date")) out.offer_date = offer.offerDate;
  if (allowed.has("joining_date")) out.joining_date = offer.joiningDate;

  return out;
}
