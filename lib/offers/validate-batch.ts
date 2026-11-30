import Papa from "papaparse";
import { MAX_CSV_ROWS } from "@/lib/constants";
import { classifyEmailDomain } from "@/lib/domains/classify-email-domain";
import { nameMatchesEmail } from "@/lib/offers/name-matches-email";

interface CsvOfferRow {
  rowNumber: number;
  candidateName: string;
  candidateEmail: string;
  role: string;
  location: string;
  annualCtc: number;
  annualFixed: number;
  annualVariable: number;
  offerDate: string;
  joiningDate: string | null;
  expiresOn: string | null;
  flags: string[];
  hasBlockingError: boolean;
}

export interface BatchValidationResult {
  rows: CsvOfferRow[];
  totalRows: number;
  blockingError: string | null;
}

const ISO_DATE_RE = /^\d{4}-\d{2}-\d{2}$/;
const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

function parseIntField(raw: unknown): number | null {
  if (typeof raw === "number" && Number.isInteger(raw)) {
    return raw;
  }
  const cleaned = String(raw ?? "").trim().replace(/,/g, "");
  if (!/^\d+$/.test(cleaned)) {
    return null;
  }
  const n = Number(cleaned);
  return Number.isSafeInteger(n) && n >= 0 ? n : null;
}

function median(values: number[]): number {
  const sorted = [...values].sort((a, b) => a - b);
  const mid = Math.floor(sorted.length / 2);
  return sorted.length % 2 === 0
    ? (sorted[mid - 1] + sorted[mid]) / 2
    : sorted[mid];
}

type RawRow = Record<string, string>;

function field(raw: RawRow, key: string): string {
  return (raw[key] ?? "").trim();
}

interface ParsedMoney {
  annualCtc: number | null;
  annualFixed: number | null;
  annualVariable: number | null;
}

function parseMoney(raw: RawRow): ParsedMoney {
  return {
    annualCtc: parseIntField(raw.annual_ctc),
    annualFixed: parseIntField(raw.annual_fixed),
    annualVariable: field(raw, "annual_variable") === "" ? 0 : parseIntField(raw.annual_variable),
  };
}

/** Returns the blocking errors for one row (missing or malformed required fields). */
function blockingFlags(row: CsvOfferRow, money: ParsedMoney): string[] {
  const { annualCtc, annualFixed, annualVariable } = money;
  const checks: Array<[boolean, string]> = [
    [!row.candidateName, "Missing candidate_name"],
    [!row.candidateEmail || !EMAIL_RE.test(row.candidateEmail), "Invalid or missing candidate_email"],
    [!row.role, "Missing role"],
    [annualCtc === null || annualCtc <= 0, "Invalid annual_ctc"],
    [annualFixed === null || annualFixed < 0, "Invalid annual_fixed"],
    [annualVariable === null || annualVariable < 0, "Invalid annual_variable"],
    [!ISO_DATE_RE.test(row.offerDate), "Invalid offer_date (use YYYY-MM-DD)"],
    [Boolean(row.joiningDate) && !ISO_DATE_RE.test(row.joiningDate ?? ""), "Invalid joining_date (use YYYY-MM-DD)"],
    [Boolean(row.expiresOn) && !ISO_DATE_RE.test(row.expiresOn ?? ""), "Invalid expires_on (use YYYY-MM-DD)"],
  ];
  return checks.filter(([bad]) => bad).map(([, message]) => message);
}

/** Returns domain typo, disposable and name-mismatch flags for a well-formed email. */
function emailFlags(row: CsvOfferRow): string[] {
  if (!row.candidateEmail || !EMAIL_RE.test(row.candidateEmail)) return [];
  const flags: string[] = [];
  const domainClass = classifyEmailDomain(row.candidateEmail);
  if (domainClass.kind === "typo") {
    flags.push(`Possible typo domain (${domainClass.registrableDomain} -> ${domainClass.suggestion})`);
  } else if (domainClass.kind === "disposable") {
    flags.push("Disposable email domain");
  }
  if (row.candidateName && !nameMatchesEmail(row.candidateName, row.candidateEmail)) {
    flags.push("Email may not belong to this person");
  }
  return flags;
}

/** Returns the advisory flags (duplicates, domain typos, name mismatch, CTC sum) for one row. */
function advisoryFlags(row: CsvOfferRow, money: ParsedMoney, emailCount: number): string[] {
  const flags: string[] = [];
  if (row.candidateEmail && emailCount > 1) {
    flags.push("Duplicate email in batch");
  }
  flags.push(...emailFlags(row));
  const { annualCtc, annualFixed, annualVariable } = money;
  if (
    annualCtc !== null &&
    annualFixed !== null &&
    annualVariable !== null &&
    annualFixed + annualVariable !== annualCtc
  ) {
    flags.push("CTC does not equal fixed + variable");
  }
  return flags;
}

function buildRow(raw: RawRow, index: number, emailCounts: Map<string, number>): CsvOfferRow {
  const money = parseMoney(raw);
  const row: CsvOfferRow = {
    rowNumber: index + 2,
    candidateName: field(raw, "candidate_name"),
    candidateEmail: field(raw, "candidate_email").toLowerCase(),
    role: field(raw, "role"),
    location: field(raw, "location"),
    annualCtc: money.annualCtc ?? 0,
    annualFixed: money.annualFixed ?? 0,
    annualVariable: money.annualVariable ?? 0,
    offerDate: field(raw, "offer_date"),
    joiningDate: field(raw, "joining_date") || null,
    expiresOn: field(raw, "expires_on") || null,
    flags: [],
    hasBlockingError: false,
  };
  const blocking = blockingFlags(row, money);
  row.hasBlockingError = blocking.length > 0;
  row.flags = [
    ...blocking,
    ...advisoryFlags(row, money, emailCounts.get(row.candidateEmail) ?? 0),
  ];
  return row;
}

function countEmails(data: RawRow[]): Map<string, number> {
  const counts = new Map<string, number>();
  for (const raw of data) {
    const email = field(raw, "candidate_email").toLowerCase();
    if (email) {
      counts.set(email, (counts.get(email) ?? 0) + 1);
    }
  }
  return counts;
}

/** Flags rows whose CTC is more than 2x or less than 0.5x the batch median for the same role. */
function flagOutliers(rows: CsvOfferRow[]): void {
  const scored = rows.filter((row) => !row.hasBlockingError && row.role);
  const byRole = new Map<string, number[]>();
  for (const row of scored) {
    const key = row.role.toLowerCase();
    byRole.set(key, [...(byRole.get(key) ?? []), row.annualCtc]);
  }
  for (const row of scored) {
    const list = byRole.get(row.role.toLowerCase()) ?? [];
    if (list.length < 3) continue;
    const med = median(list);
    if (med > 0 && (row.annualCtc > med * 2 || row.annualCtc < med * 0.5)) {
      row.flags.push("Outlier CTC for this role");
    }
  }
}

/** Parses and validates a CSV offer batch against schema, typo, duplicate, name-email, and outlier rules. */
export function validateOfferBatchCsv(csvText: string): BatchValidationResult {
  const parsed = Papa.parse<RawRow>(csvText.trim(), {
    header: true,
    skipEmptyLines: true,
    transformHeader: (h) => h.trim().toLowerCase(),
  });

  if (parsed.data.length === 0) {
    return { rows: [], totalRows: 0, blockingError: "The CSV file has no data rows." };
  }
  if (parsed.data.length > MAX_CSV_ROWS) {
    return {
      rows: [],
      totalRows: parsed.data.length,
      blockingError: `CSV has ${parsed.data.length} rows. Maximum allowed per batch is ${MAX_CSV_ROWS}.`,
    };
  }

  const emailCounts = countEmails(parsed.data);
  const rows = parsed.data.map((raw, index) => buildRow(raw, index, emailCounts));
  flagOutliers(rows);
  return { rows, totalRows: rows.length, blockingError: null };
}
