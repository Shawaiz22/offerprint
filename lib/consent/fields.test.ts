import { describe, expect, it } from "vitest";
import { CONSENT_FIELDS, CONSENT_FIELD_LABELS, pickConsentedOfferFields } from "./fields";

const offer = {
  issuerNameAtIssue: "Nimbus Ledger Pvt Ltd",
  role: "Software Engineer",
  location: "Pune",
  annualCtc: 950000,
  annualFixed: 850000,
  annualVariable: 100000,
  offerStatus: "Offered",
  verificationStatus: "Verified",
  offerDate: "2026-11-15",
  joiningDate: "2027-06-01",
};

describe("pickConsentedOfferFields", () => {
  it("returns nothing when no field is allowed", () => {
    expect(pickConsentedOfferFields(offer, [])).toEqual({});
  });
  it("returns only the allowed fields", () => {
    expect(pickConsentedOfferFields(offer, ["role", "annual_ctc"])).toEqual({
      role: "Software Engineer",
      annual_ctc: 950000,
    });
  });
  it("ignores unknown field names", () => {
    expect(pickConsentedOfferFields(offer, ["ssn", "role"])).toEqual({ role: "Software Engineer" });
  });
  it("maps every consent field to the matching offer value", () => {
    expect(pickConsentedOfferFields(offer, CONSENT_FIELDS)).toEqual({
      company: "Nimbus Ledger Pvt Ltd",
      role: "Software Engineer",
      location: "Pune",
      annual_ctc: 950000,
      annual_fixed: 850000,
      annual_variable: 100000,
      offer_status: "Offered",
      verification_status: "Verified",
      offer_date: "2026-11-15",
      joining_date: "2027-06-01",
    });
  });
  it("keeps null values for missing optional data", () => {
    const out = pickConsentedOfferFields(
      { ...offer, location: null, annualVariable: null, joiningDate: null },
      ["location", "annual_variable", "joining_date"],
    );
    expect(out).toEqual({ location: null, annual_variable: null, joining_date: null });
  });
  it("has a label for each field", () => {
    for (const f of CONSENT_FIELDS) expect(CONSENT_FIELD_LABELS[f]).toBeTruthy();
  });
});
