import { NextResponse } from "next/server";

const SAMPLE_CSV = [
  "candidate_name,candidate_email,role,location,annual_ctc,annual_fixed,annual_variable,offer_date,joining_date,expires_on",
  "Riya Verma,riya.verma@inbox.example,Software Engineer,Pune,950000,850000,100000,2026-11-29,2027-06-01,2026-12-29",
  "Aman Khanna,aman.khanna@inbox.example,Embedded Engineer,Bengaluru,1050000,950000,100000,2026-11-29,2027-06-15,2026-12-29",
].join("\n");

/** Serves a downloadable sample CSV template for bulk offer issuing. */
export async function GET() {
  return new NextResponse(SAMPLE_CSV, {
    status: 200,
    headers: {
      "Content-Type": "text/csv; charset=utf-8",
      "Content-Disposition": 'attachment; filename="offerprint-sample-offers.csv"',
    },
  });
}
