import { describe, expect, it } from "vitest";
import { confirmSubmissionSchema, readConfirmForm } from "./confirm-schema";

const DOC_ID = "123e4567-e89b-42d3-a456-426614174000";

function validForm(overrides: Record<string, string> = {}): FormData {
  const data = new FormData();
  const base: Record<string, string> = {
    documentId: DOC_ID,
    fileSha256: "a".repeat(64),
    extractionJson: "{}",
    issuerName: "Nimbus Ledger",
    candidateName: "Asha Rao",
    role: "SDE",
    annualCtc: "1200000",
    annualFixed: "1000000",
    offerDate: "2026-11-01",
    ...overrides,
  };
  for (const [k, v] of Object.entries(base)) data.set(k, v);
  return data;
}

describe("readConfirmForm + confirmSubmissionSchema", () => {
  it("defaults missing optional fields and coerces money to integers", () => {
    const parsed = confirmSubmissionSchema.parse(readConfirmForm(validForm()));
    expect(parsed).toMatchObject({
      annualCtc: 1200000,
      annualVariable: 0,
      pdfTextLayer: "",
      issuerEmail: "",
      offerCode: "",
      joiningDate: "",
    });
  });

  it("trims text and keeps provided optional values", () => {
    const parsed = confirmSubmissionSchema.parse(
      readConfirmForm(validForm({ issuerName: "  Nimbus Ledger  ", annualVariable: "200000", joiningDate: "2026-12-01" })),
    );
    expect(parsed.issuerName).toBe("Nimbus Ledger");
    expect(parsed.annualVariable).toBe(200000);
    expect(parsed.joiningDate).toBe("2026-12-01");
  });

  it.each([
    ["document id is not a uuid", { documentId: "nope" }],
    ["sha256 is the wrong length", { fileSha256: "abc" }],
    ["CTC is zero", { annualCtc: "0" }],
    ["CTC has decimals", { annualCtc: "10.5" }],
    ["CTC is absurdly large", { annualCtc: "2000000000" }],
    ["date is not ISO", { offerDate: "01/11/2026" }],
    ["issuer name is blank", { issuerName: "   " }],
    ["extraction payload is too long", { extractionJson: "x".repeat(25001) }],
  ])("rejects when %s", (_label, override) => {
    expect(confirmSubmissionSchema.safeParse(readConfirmForm(validForm(override))).success).toBe(false);
  });

  it("rejects missing required fields and unknown keys", () => {
    expect(confirmSubmissionSchema.safeParse(readConfirmForm(new FormData())).success).toBe(false);
    const raw = { ...readConfirmForm(validForm()), role: "SDE", isAdmin: "true" };
    expect(confirmSubmissionSchema.safeParse(raw).success).toBe(false);
  });
});
