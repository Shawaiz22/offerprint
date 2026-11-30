import { z } from "zod";

const isoDate = z.string().regex(/^\d{4}-\d{2}-\d{2}$/);

/** Strict schema for the offer fields a candidate confirms after extraction. */
export const confirmSubmissionSchema = z
  .object({
    documentId: z.string().uuid(),
    fileSha256: z.string().length(64),
    pdfTextLayer: z.string().max(12000).default(""),
    extractionJson: z.string().max(25000),
    issuerName: z.string().trim().min(1).max(200),
    issuerEmail: z.string().trim().max(254).optional().or(z.literal("")),
    issuerWebsite: z.string().trim().max(200).optional().or(z.literal("")),
    offerCode: z.string().trim().max(40).optional().or(z.literal("")),
    candidateName: z.string().trim().min(1).max(200),
    role: z.string().trim().min(1).max(200),
    location: z.string().trim().max(200).optional().or(z.literal("")),
    annualCtc: z.coerce.number().int().positive().max(1_000_000_000),
    annualFixed: z.coerce.number().int().nonnegative().max(1_000_000_000),
    annualVariable: z.coerce.number().int().nonnegative().max(1_000_000_000).default(0),
    offerDate: isoDate,
    joiningDate: isoDate.optional().or(z.literal("")),
    expiryDate: isoDate.optional().or(z.literal("")),
  })
  .strict();

export type ConfirmedSubmissionFields = z.infer<typeof confirmSubmissionSchema>;

const FORM_FIELDS_WITH_EMPTY_DEFAULT = [
  "pdfTextLayer",
  "issuerEmail",
  "issuerWebsite",
  "offerCode",
  "location",
  "joiningDate",
  "expiryDate",
] as const;

const FORM_FIELDS_REQUIRED = [
  "documentId",
  "fileSha256",
  "extractionJson",
  "issuerName",
  "candidateName",
  "role",
  "annualCtc",
  "annualFixed",
  "offerDate",
] as const;

/** Reads the confirm form into the raw object the schema validates (missing optional fields default to empty). */
export function readConfirmForm(formData: FormData): Record<string, unknown> {
  const raw: Record<string, unknown> = {};
  for (const key of FORM_FIELDS_REQUIRED) {
    raw[key] = formData.get(key);
  }
  for (const key of FORM_FIELDS_WITH_EMPTY_DEFAULT) {
    raw[key] = formData.get(key) ?? "";
  }
  raw.annualVariable = formData.get("annualVariable") ?? 0;
  return raw;
}
