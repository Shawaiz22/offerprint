import { describe, expect, it } from "vitest";
import { canCandidateChangeOfferStatus, canCompanyChangeOfferStatus } from "./status-rules";

describe("offer status rules", () => {
  it("allows candidate to accept or decline an active Offered offer", () => {
    expect(
      canCandidateChangeOfferStatus({
        currentStatus: "Offered",
        verificationStatus: "Verified",
        targetStatus: "Accepted",
        expiresOn: "2026-12-31",
        now: new Date("2026-11-29T10:00:00Z"),
      }).allowed,
    ).toBe(true);
  });

  it("blocks candidate from accepting an expired or already accepted offer", () => {
    expect(
      canCandidateChangeOfferStatus({
        currentStatus: "Offered",
        verificationStatus: "Verified",
        targetStatus: "Accepted",
        expiresOn: "2026-11-01",
        now: new Date("2026-11-29T10:00:00Z"),
      }).allowed,
    ).toBe(false);

    expect(
      canCandidateChangeOfferStatus({
        currentStatus: "Accepted",
        verificationStatus: "Verified",
        targetStatus: "Declined",
        expiresOn: null,
      }).allowed,
    ).toBe(false);
  });

  it("requires a reason for Withdrawn and Accepted status for Joined", () => {
    expect(
      canCompanyChangeOfferStatus({
        currentStatus: "Offered",
        targetStatus: "Withdrawn",
        reason: "",
      }).allowed,
    ).toBe(false);

    expect(
      canCompanyChangeOfferStatus({
        currentStatus: "Accepted",
        targetStatus: "Withdrawn",
        reason: "Role closed",
      }).allowed,
    ).toBe(true);

    expect(
      canCompanyChangeOfferStatus({
        currentStatus: "Offered",
        targetStatus: "Joined",
      }).allowed,
    ).toBe(false);

    expect(
      canCompanyChangeOfferStatus({
        currentStatus: "Accepted",
        targetStatus: "Joined",
      }).allowed,
    ).toBe(true);
  });
});
