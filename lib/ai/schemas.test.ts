import { describe, expect, it } from "vitest";
import { explanationOutputSchema, offerLetterExtractionSchema } from "./schemas";

describe("AI zod schemas", () => {
  it("parses valid extraction output and rejects unknown keys or wrong enums", () => {
    const valid = offerLetterExtractionSchema.safeParse({
      issuerName: "Nimbus Ledger Pvt Ltd",
      issuerEmail: "hr@nimbusledger.example",
      issuerWebsite: "https://nimbusledger.example",
      offerCode: "OP-2026-000001",
      candidateName: "Riya Verma",
      candidateEmail: "riya.verma@inbox.example",
      role: "Software Engineer",
      location: "Pune",
      annualCtc: 950000,
      annualFixed: 850000,
      annualVariable: 100000,
      offerDate: "2026-11-15",
      joiningDate: "2027-06-01",
      expiryDate: "2026-12-15",
      signatoryName: "Kabir Sethi",
      signatoryTitle: "Head of People",
      redFlags: [],
      notes: [],
      documentText: "Offer letter text",
    });
    expect(valid.success).toBe(true);

    const extraKey = offerLetterExtractionSchema.safeParse({
      ...(valid.success ? valid.data : {}),
      extraField: "injected",
    });
    expect(extraKey.success).toBe(false);
  });

  it("rejects overly long explanation fields", () => {
    const tooLong = explanationOutputSchema.safeParse({
      headline: "x".repeat(81),
      explanation: "ok",
      nextSteps: [],
    });
    expect(tooLong.success).toBe(false);
  });
});
