import { describe, expect, it, vi } from "vitest";
import { generateOfferLetterPdf, type GenerateOfferPdfInput } from "./generate-letter-pdf";

vi.mock("@/lib/env", () => ({ getEnv: () => ({ APP_URL: "https://offerprint.test/" }) }));

const input: GenerateOfferPdfInput = {
  code: "OP-2026-000042",
  verifyToken: "tokABCDEFGHIJKLMNOPQR",
  issuerName: "Nimbus Ledger",
  issuerDomain: "nimbusledger.example",
  candidateName: "Asha Rao",
  candidateEmail: "asha@inbox.example",
  role: "SDE",
  location: "Pune",
  annualCtc: 1200000,
  annualFixed: 1000000,
  annualVariable: 200000,
  offerDate: "2026-11-01",
  joiningDate: "2026-12-15",
  expiresOn: "2026-11-30",
};

async function textOf(bytes: Buffer): Promise<string> {
  const { extractText } = await import("unpdf");
  const res = await extractText(new Uint8Array(bytes), { mergePages: true });
  return res.text;
}

describe("generateOfferLetterPdf", () => {
  it("renders a real PDF carrying the offer code, terms and verification link", async () => {
    const bytes = await generateOfferLetterPdf(input);
    expect(bytes.subarray(0, 5).toString()).toBe("%PDF-");

    const text = await textOf(bytes);
    expect(text).toContain("OP-2026-000042");
    expect(text).toContain("Dear Asha Rao,");
    expect(text).toContain("position of SDE in Pune at Nimbus Ledger");
    expect(text).toContain("Offer valid until: 2026-11-30");
    expect(text).toContain("https://offerprint.test/verify/tokABCDEFGHIJKLMNOPQR");
  });

  it("uses fallback wording when optional dates, location and variable pay are missing", async () => {
    const bytes = await generateOfferLetterPdf({
      ...input,
      location: null,
      annualVariable: null,
      joiningDate: null,
      expiresOn: null,
    });
    const text = await textOf(bytes);
    expect(text).toContain("Joining date: To be confirmed");
    expect(text).toContain("Offer valid until: Not specified");
    expect(text).not.toContain(" in Pune");
  });
});
