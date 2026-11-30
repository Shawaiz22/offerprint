import { describe, expect, it } from "vitest";
import { nameMatchesEmail } from "./name-matches-email";
import { canCandidateChangeOfferStatus, canCompanyChangeOfferStatus } from "./status-rules";

describe("nameMatchesEmail edge cases", () => {
  it("fails for an empty or symbol-only local part", () => {
    expect(nameMatchesEmail("Riya Verma", "@inbox.example")).toBe(false);
    expect(nameMatchesEmail("Riya Verma", "...@inbox.example")).toBe(false);
  });
  it("fails for a name with no letters", () => {
    expect(nameMatchesEmail("1234", "riya@inbox.example")).toBe(false);
    expect(nameMatchesEmail("   ", "riya@inbox.example")).toBe(false);
  });
  it("matches first initial plus last name and ignores case and punctuation", () => {
    expect(nameMatchesEmail("Riya Verma", "r.verma@inbox.example")).toBe(true);
    expect(nameMatchesEmail("RIYA verma", "RIYA_V@inbox.example")).toBe(true);
  });
  it("does not use initials for a single-word name or short tokens", () => {
    expect(nameMatchesEmail("Ab", "xab@inbox.example")).toBe(false);
    expect(nameMatchesEmail("Li", "zz@inbox.example")).toBe(false);
  });
  it("does not match an unrelated email", () => {
    expect(nameMatchesEmail("Riya Verma", "aman.khanna@inbox.example")).toBe(false);
  });
});

describe("canCandidateChangeOfferStatus edge cases", () => {
  const base = { currentStatus: "Offered" as const, verificationStatus: "Verified" as const, targetStatus: "Accepted" as const, expiresOn: null };
  const now = new Date("2026-11-29T10:00:00Z");
  it("blocks when verification status is Expired even without an expiry date", () => {
    expect(canCandidateChangeOfferStatus({ ...base, verificationStatus: "Expired", now })).toEqual({ allowed: false, reason: "This offer has expired." });
  });
  it("allows on the expiry day and blocks the day after", () => {
    expect(canCandidateChangeOfferStatus({ ...base, expiresOn: "2026-11-29", now })).toEqual({ allowed: true });
    expect(canCandidateChangeOfferStatus({ ...base, expiresOn: "2026-11-28", now })).toMatchObject({ allowed: false, reason: expect.stringContaining("expiry") });
  });
  it("blocks a non-Offered offer with the current status in the message", () => {
    expect(canCandidateChangeOfferStatus({ ...base, currentStatus: "Joined", now })).toMatchObject({ allowed: false, reason: expect.stringContaining("Joined") });
  });
  it("uses the current date when none is given", () => {
    expect(canCandidateChangeOfferStatus({ ...base, expiresOn: "2000-01-01" })).toMatchObject({ allowed: false });
  });
});

describe("canCompanyChangeOfferStatus edge cases", () => {
  it("rejects withdrawing twice, with short or missing reasons, and allows a real reason", () => {
    expect(canCompanyChangeOfferStatus({ currentStatus: "Withdrawn", targetStatus: "Withdrawn", reason: "because" })).toMatchObject({ allowed: false, reason: "Offer is already withdrawn." });
    expect(canCompanyChangeOfferStatus({ currentStatus: "Offered", targetStatus: "Withdrawn" })).toMatchObject({ allowed: false });
    expect(canCompanyChangeOfferStatus({ currentStatus: "Offered", targetStatus: "Withdrawn", reason: " ab " })).toMatchObject({ allowed: false });
    expect(canCompanyChangeOfferStatus({ currentStatus: "Offered", targetStatus: "Withdrawn", reason: "Budget cut" })).toEqual({ allowed: true });
  });
  it("allows Joined only from Accepted", () => {
    expect(canCompanyChangeOfferStatus({ currentStatus: "Accepted", targetStatus: "Joined" })).toEqual({ allowed: true });
    expect(canCompanyChangeOfferStatus({ currentStatus: "Offered", targetStatus: "Joined" })).toMatchObject({ allowed: false });
  });
});
