import { describe, expect, it } from "vitest";
import { validateOfferBatchCsv } from "./validate-batch";

describe("validateOfferBatchCsv", () => {
  it("flags both a shifted row and a gmial.com typo", () => {
    const csv = [
      "candidate_name,candidate_email,role,location,annual_ctc,annual_fixed,annual_variable,offer_date,joining_date,expires_on",
      "Riya Verma,riya.verma@gmial.com,Software Engineer,Pune,950000,850000,100000,2026-11-15,2027-06-01,2026-12-15",
      "Aman Khanna,aman.khanna@inbox.example,Pune,1050000,950000,100000,2026-11-15,2027-06-01,2026-12-15,",
    ].join("\n");

    const res = validateOfferBatchCsv(csv);
    expect(res.blockingError).toBeNull();
    expect(res.rows).toHaveLength(2);
    expect(res.rows[0].flags.some((f) => f.includes("gmail.com"))).toBe(true);
    expect(res.rows[1].hasBlockingError).toBe(true);
    expect(res.rows[1].flags.some((f) => f.includes("Invalid annual_variable"))).toBe(true);
  });

  it("flags duplicate emails, CTC sum mismatch, and outlier CTC", () => {
    const csv = [
      "candidate_name,candidate_email,role,location,annual_ctc,annual_fixed,annual_variable,offer_date,joining_date,expires_on",
      "Neha Iyer,neha.iyer@inbox.example,SDE,Pune,1000000,900000,100000,2026-11-15,,",
      "Neha Iyer,neha.iyer@inbox.example,SDE,Pune,1000000,800000,100000,2026-11-15,,",
      "Arjun Menon,arjun.menon@inbox.example,SDE,Pune,3000000,2700000,300000,2026-11-15,,",
    ].join("\n");

    const res = validateOfferBatchCsv(csv);
    expect(res.rows[0].flags).toContain("Duplicate email in batch");
    expect(res.rows[1].flags).toContain("CTC does not equal fixed + variable");
    expect(res.rows[2].flags).toContain("Outlier CTC for this role");
  });
});
