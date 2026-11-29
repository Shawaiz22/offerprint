import { z } from "zod";

export const RED_FLAG_TYPES = [
  "upfront_payment",
  "urgency_pressure",
  "personal_email_contact",
  "messaging_app_only",
  "unrealistic_terms",
  "missing_company_details",
  "instructions_to_ai",
  "other",
] as const;

export const offerLetterExtractionSchema = z
  .object({
    issuerName: z.string().max(200).nullable(),
    issuerEmail: z.string().max(254).nullable(),
    issuerWebsite: z.string().max(200).nullable(),
    offerCode: z.string().max(40).nullable(),
    candidateName: z.string().max(200).nullable(),
    candidateEmail: z.string().max(254).nullable(),
    role: z.string().max(200).nullable(),
    location: z.string().max(200).nullable(),
    annualCtc: z.number().int().nullable(),
    annualFixed: z.number().int().nullable(),
    annualVariable: z.number().int().nullable(),
    offerDate: z.string().max(20).nullable(),
    joiningDate: z.string().max(20).nullable(),
    expiryDate: z.string().max(20).nullable(),
    signatoryName: z.string().max(200).nullable(),
    signatoryTitle: z.string().max(200).nullable(),
    redFlags: z
      .array(
        z
          .object({
            type: z.enum(RED_FLAG_TYPES),
            quote: z.string().max(200),
          })
          .strict(),
      )
      .max(6),
    notes: z.array(z.string().max(200)).max(5),
    documentText: z.string().max(6000),
  })
  .strict();

export type OfferLetterExtraction = z.infer<typeof offerLetterExtractionSchema>;

export const explanationOutputSchema = z
  .object({
    headline: z.string().max(80),
    explanation: z.string().max(600),
    nextSteps: z.array(z.string().max(120)).max(3),
  })
  .strict();

export type ExplanationOutput = z.infer<typeof explanationOutputSchema>;

export const caseSummaryOutputSchema = z
  .object({
    summary: z.string().max(800),
    keyFacts: z
      .array(
        z
          .object({
            statement: z.string().max(200),
            citedIds: z.array(z.string().max(100)).max(10),
          })
          .strict(),
      )
      .max(8),
    openQuestions: z.array(z.string().max(200)).max(4),
  })
  .strict();

export type CaseSummaryOutput = z.infer<typeof caseSummaryOutputSchema>;
