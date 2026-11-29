import Papa from "papaparse";
import { MAX_CSV_ROWS } from "@/lib/constants";
import { classifyEmailDomain } from "@/lib/domains/classify-email-domain";
import { nameMatchesEmail } from "@/lib/offers/name-matches-email";

export interface CsvOfferRow {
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

/** Parses and validates a CSV offer batch against schema, typo, duplicate, name-email, and outlier rules. */
export function validateOfferBatchCsv(csvText: string): BatchValidationResult {
  const parsed = Papa.parse<Record<string, string>>(csvText.trim(), {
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

  const emailCounts = new Map<string, number>();
  for (const raw of parsed.data) {
    const email = (raw.candidate_email ?? "").trim().toLowerCase();
    if (email) {
      emailCounts.set(email, (emailCounts.get(email) ?? 0) + 1);
    }
  }

  const rows: CsvOfferRow[] = parsed.data.map((raw, index) => {
    const rowNumber = index + 2;
    const candidateName = (raw.candidate_name ?? "").trim();
    const candidateEmail = (raw.candidate_email ?? "").trim().toLowerCase();
    const role = (raw.role ?? "").trim();
    const location = (raw.location ?? "").trim();
    const annualCtc = parseIntField(raw.annual_ctc);
    const annualFixed = parseIntField(raw.annual_fixed);
    const annualVariable =
      (raw.annual_variable ?? "").trim() === "" ? 0 : parseIntField(raw.annual_variable);
    const offerDate = (raw.offer_date ?? "").trim();
    const joiningDate = (raw.joining_date ?? "").trim() || null;
    const expiresOn = (raw.expires_on ?? "").trim() || null;

    const flags: string[] = [];
    let hasBlockingError = false;

    if (!candidateName) {
      flags.push("Missing candidate_name");
      hasBlockingError = true;
    }
    if (!candidateEmail || !EMAIL_RE.test(candidateEmail)) {
      flags.push("Invalid or missing candidate_email");
      hasBlockingError = true;
    }
    if (!role) {
      flags.push("Missing role");
      hasBlockingError = true;
    }
    if (annualCtc === null || annualCtc <= 0) {
      flags.push("Invalid annual_ctc");
      hasBlockingError = true;
    }
    if (annualFixed === null || annualFixed < 0) {
      flags.push("Invalid annual_fixed");
      hasBlockingError = true;
    }
    if (annualVariable === null || annualVariable < 0) {
      flags.push("Invalid annual_variable");
      hasBlockingError = true;
    }
    if (!ISO_DATE_RE.test(offerDate)) {
      flags.push("Invalid offer_date (use YYYY-MM-DD)");
      hasBlockingError = true;
    }
    if (joiningDate && !ISO_DATE_RE.test(joiningDate)) {
      flags.push("Invalid joining_date (use YYYY-MM-DD)");
      hasBlockingError = true;
    }
    if (expiresOn && !ISO_DATE_RE.test(expiresOn)) {
      flags.push("Invalid expires_on (use YYYY-MM-DD)");
      hasBlockingError = true;
    }

    if (candidateEmail && (emailCounts.get(candidateEmail) ?? 0) > 1) {
      flags.push("Duplicate email in batch");
    }

    if (candidateEmail && EMAIL_RE.test(candidateEmail)) {
      const domainClass = classifyEmailDomain(candidateEmail);
      if (domainClass.kind === "typo") {
        flags.push(`Possible typo domain (${domainClass.registrableDomain} -> ${domainClass.suggestion})`);
      } else if (domainClass.kind === "disposable") {
        flags.push("Disposable email domain");
      }
      if (candidateName && !nameMatchesEmail(candidateName, candidateEmail)) {
        flags.push("Email may not belong to this person");
      }
    }

    if (
      annualCtc !== null &&
      annualFixed !== null &&
      annualVariable !== null &&
      annualFixed + annualVariable !== annualCtc
    ) {
      flags.push("CTC does not equal fixed + variable");
    }

    return {
      rowNumber,
      candidateName,
      candidateEmail,
      role,
      location,
      annualCtc: annualCtc ?? 0,
      annualFixed: annualFixed ?? 0,
      annualVariable: annualVariable ?? 0,
      offerDate,
      joiningDate,
      expiresOn,
      flags,
      hasBlockingError,
    };
  });

  // Outlier CTC check (>2x or <0.5x batch median for the same role)
  const roleCtcMap = new Map<string, number[]>();
  for (const row of rows) {
    if (!row.hasBlockingError && row.role) {
      const key = row.role.toLowerCase();
      const list = roleCtcMap.get(key) ?? [];
      list.push(row.annualCtc);
      roleCtcMap.set(key, list);
    }
  }

  for (const row of rows) {
    if (!row.hasBlockingError && row.role) {
      const list = roleCtcMap.get(row.role.toLowerCase()) ?? [];
      if (list.length >= 3) {
        const med = median(list);
        if (med > 0 && (row.annualCtc > med * 2 || row.annualCtc < med * 0.5)) {
          row.flags.push("Outlier CTC for this role");
        }
      }
    }
  }

  return { rows, totalRows: rows.length, blockingError: null };
}
