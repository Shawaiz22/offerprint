import { describe, expect, it } from "vitest";
import { MAX_CSV_ROWS } from "@/lib/constants";
import { validateOfferBatchCsv } from "./validate-batch";

const HEADER =
  "candidate_name,candidate_email,role,location,annual_ctc,annual_fixed,annual_variable,offer_date,joining_date,expires_on";
const row = (over: Partial<Record<string, string>> = {}) => {
  const d: Record<string, string> = {
    candidate_name: "Riya Verma",
    candidate_email: "riya.verma@inbox.example",
    role: "Engineer",
    location: "Pune",
    annual_ctc: "950000",
    annual_fixed: "850000",
    annual_variable: "100000",
    offer_date: "2026-11-15",
    joining_date: "2027-06-01",
    expires_on: "2026-12-15",
    ...over,
  };
  return HEADER.split(",").map((k) => d[k]).join(",");
};
const run = (...rows: string[]) => validateOfferBatchCsv([HEADER, ...rows].join("\n"));

describe("validateOfferBatchCsv edge cases", () => {
  it("returns a blocking error for an empty file or header-only file", () => {
    expect(validateOfferBatchCsv("")).toMatchObject({ rows: [], totalRows: 0, blockingError: "The CSV file has no data rows." });
    expect(validateOfferBatchCsv(HEADER)).toMatchObject({ totalRows: 0, blockingError: expect.stringContaining("no data rows") });
  });

  it("rejects batches over the row limit without returning rows", () => {
    const rows = Array.from({ length: MAX_CSV_ROWS + 1 }, (_, i) => row({ candidate_email: `p${i}@inbox.example` }));
    const res = run(...rows);
    expect(res.rows).toEqual([]);
    expect(res.totalRows).toBe(MAX_CSV_ROWS + 1);
    expect(res.blockingError).toContain(`Maximum allowed per batch is ${MAX_CSV_ROWS}`);
  });

  it("accepts exactly the row limit", () => {
    const rows = Array.from({ length: MAX_CSV_ROWS }, (_, i) => row({ candidate_name: `Person${i}`, candidate_email: `person${i}@inbox.example` }));
    const res = run(...rows);
    expect(res.blockingError).toBeNull();
    expect(res.rows).toHaveLength(MAX_CSV_ROWS);
  });

  it("parses a clean row, numbering from the first data row at line 2", () => {
    const res = run(row());
    expect(res.rows[0]).toMatchObject({
      rowNumber: 2,
      candidateName: "Riya Verma",
      candidateEmail: "riya.verma@inbox.example",
      annualCtc: 950000,
      annualFixed: 850000,
      annualVariable: 100000,
      joiningDate: "2027-06-01",
      expiresOn: "2026-12-15",
      flags: [],
      hasBlockingError: false,
    });
  });

  it("normalizes headers, trims and lowercases emails, and accepts comma-grouped numbers", () => {
    const res = validateOfferBatchCsv(
      ` Candidate_Name , CANDIDATE_EMAIL ,role,location,annual_ctc,annual_fixed,annual_variable,offer_date\n Riya Verma , RIYA.VERMA@Inbox.Example ,Engineer,Pune,"9,50,000","8,50,000","1,00,000",2026-11-15`,
    );
    expect(res.rows[0]).toMatchObject({ candidateEmail: "riya.verma@inbox.example", annualCtc: 950000, flags: [] });
    expect(res.rows[0].joiningDate).toBeNull();
    expect(res.rows[0].expiresOn).toBeNull();
  });

  it("defaults a blank annual_variable to zero", () => {
    const res = run(row({ annual_variable: "", annual_fixed: "950000" }));
    expect(res.rows[0]).toMatchObject({ annualVariable: 0, flags: [], hasBlockingError: false });
  });

  it("flags every missing or invalid required field as blocking", () => {
    const res = run(
      row({
        candidate_name: "",
        candidate_email: "not-an-email",
        role: "",
        annual_ctc: "0",
        annual_fixed: "-5",
        annual_variable: "abc",
        offer_date: "15/11/2026",
        joining_date: "soon",
        expires_on: "2026-13",
      }),
    );
    expect(res.rows[0].hasBlockingError).toBe(true);
    expect(res.rows[0].flags).toEqual([
      "Missing candidate_name",
      "Invalid or missing candidate_email",
      "Missing role",
      "Invalid annual_ctc",
      "Invalid annual_fixed",
      "Invalid annual_variable",
      "Invalid offer_date (use YYYY-MM-DD)",
      "Invalid joining_date (use YYYY-MM-DD)",
      "Invalid expires_on (use YYYY-MM-DD)",
    ]);
  });

  it("rejects non-integer and unsafe money values", () => {
    const res = run(row({ annual_ctc: "9.5", annual_fixed: "99999999999999999999", annual_variable: "1e5" }));
    expect(res.rows[0].flags).toEqual(
      expect.arrayContaining(["Invalid annual_ctc", "Invalid annual_fixed", "Invalid annual_variable"]),
    );
    expect(res.rows[0].annualCtc).toBe(0);
  });

  it("flags disposable domains and names that do not match the email", () => {
    const res = run(row({ candidate_email: "riya.verma@mailinator.com" }), row({ candidate_name: "Aman Khanna", candidate_email: "zzz@inbox.example" }));
    expect(res.rows[0].flags).toContain("Disposable email domain");
    expect(res.rows[1].flags).toContain("Email may not belong to this person");
  });

  it("does not add typo or name flags for a malformed email", () => {
    const res = run(row({ candidate_email: "riya@@gmial" }));
    expect(res.rows[0].flags).toEqual(["Invalid or missing candidate_email"]);
  });

  it("does not flag a CTC mismatch when a money field is invalid", () => {
    const res = run(row({ annual_fixed: "x" }));
    expect(res.rows[0].flags).not.toContain("CTC does not equal fixed + variable");
  });

  it("detects duplicate emails regardless of case", () => {
    const res = run(row({ candidate_email: "riya.verma@inbox.example" }), row({ candidate_email: "RIYA.VERMA@inbox.example" }));
    expect(res.rows.every((r) => r.flags.includes("Duplicate email in batch"))).toBe(true);
  });

  it("detects outliers above and below the role median, case-insensitively by role, with 3 or more rows", () => {
    const mk = (n: string, ctc: number, role = "SDE") =>
      row({ candidate_name: n, candidate_email: `${n.toLowerCase()}@inbox.example`, role, annual_ctc: String(ctc), annual_fixed: String(ctc), annual_variable: "0" });
    const res = run(mk("Aaa", 1000000), mk("Bbb", 1000000, "sde"), mk("Ccc", 3000000), mk("Ddd", 300000));
    expect(res.rows[2].flags).toContain("Outlier CTC for this role");
    expect(res.rows[3].flags).toContain("Outlier CTC for this role");
    expect(res.rows[0].flags).not.toContain("Outlier CTC for this role");
    const small = run(mk("Aaa", 1000000), mk("Bbb", 5000000));
    expect(small.rows.flatMap((r) => r.flags)).not.toContain("Outlier CTC for this role");
  });

  it("excludes rows with blocking errors from the median", () => {
    const mk = (n: string, ctc: string) =>
      row({ candidate_name: n, candidate_email: `${n.toLowerCase()}@inbox.example`, annual_ctc: ctc, annual_fixed: ctc, annual_variable: "0" });
    const res = run(mk("Aaa", "1000000"), mk("Bbb", "1000000"), mk("Ccc", "x"));
    expect(res.rows.flatMap((r) => r.flags)).not.toContain("Outlier CTC for this role");
  });

  it("computes the median of an even-sized group as the mean of the middle two", () => {
    const mk = (n: string, ctc: number) =>
      row({ candidate_name: n, candidate_email: `${n.toLowerCase()}@inbox.example`, annual_ctc: String(ctc), annual_fixed: String(ctc), annual_variable: "0" });
    const res = run(mk("Aaa", 400000), mk("Bbb", 600000), mk("Ccc", 1000000), mk("Ddd", 1200000));
    expect(res.rows.flatMap((r) => r.flags)).not.toContain("Outlier CTC for this role");
    const res2 = run(mk("Aaa", 100000), mk("Bbb", 100000), mk("Ccc", 100000), mk("Ddd", 500000));
    expect(res2.rows[3].flags).toContain("Outlier CTC for this role");
  });
});
