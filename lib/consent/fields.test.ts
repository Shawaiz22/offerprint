import { describe, expect, it } from "vitest";
import { pickConsentedOfferFields } from "./fields";

describe("pickConsentedOfferFields", () => {
  it("exposes only the approved fields and omits unapproved compensation", () => {
    const projected = pickConsentedOfferFields(
      {
        issuerNameAtIssue: "Kestrel Robotics",
        role: "Embedded Engineer",
        location: "Bengaluru",
        annualCtc: 1100000,
        annualFixed: 1000000,
        annualVariable: 100000,
        offerStatus: "Accepted",
        verificationStatus: "Verified",
        offerDate: "2026-11-15",
        joiningDate: "2027-06-01",
      },
      ["annual_ctc", "verification_status"],
    );

    expect(projected).toEqual({
      annual_ctc: 1100000,
      verification_status: "Verified",
    });
    expect("annual_fixed" in projected).toBe(false);
    expect("company" in projected).toBe(false);
  });
});
