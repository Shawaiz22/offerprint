import type { VerificationStatus, OfferStatus } from "@/lib/offers/status-rules";
import type { OfferLetterExtraction } from "@/lib/ai/schemas";
import { matchIssuerRecord } from "./issuer-match";
import { collectSignalChecks } from "./signal-checks";
import type {
  FieldVerificationResult,
  OfferCheckItem,
  SubmissionCheckContext,
} from "./types";

export type { OfferCheckItem } from "./types";

/** Computes the verification status purely from offer status, expiry, and proven checks. */
export function computeVerificationStatus(params: {
  offerStatus: OfferStatus;
  expiryDate: string | null;
  issuerMatched: boolean;
  checks: readonly OfferCheckItem[];
  now?: Date;
}): VerificationStatus {
  if (params.offerStatus === "Offered" && params.expiryDate) {
    const todayIso = (params.now ?? new Date()).toISOString().slice(0, 10);
    if (params.expiryDate < todayIso) {
      return "Expired";
    }
  }

  const provenFailed = params.checks.some((c) => c.strength === "proven" && !c.passed);
  if (provenFailed) {
    return "Rejected";
  }

  if (params.issuerMatched) {
    return "Verified";
  }

  return "Pending Verification";
}

/** Returns true if scam warning box must be shown to the candidate. */
export function hasScamWarning(
  checks: readonly OfferCheckItem[],
  redFlags: OfferLetterExtraction["redFlags"],
): boolean {
  const hasUpfrontPayment = redFlags.some((f) => f.type === "upfront_payment");
  const domainMismatchFailed = checks.some((c) => c.code === "DOMAIN_MISMATCH" && !c.passed);
  const freeEmailFailed = checks.some((c) => c.code === "FREE_EMAIL_SENDER" && !c.passed);
  return hasUpfrontPayment || domainMismatchFailed || freeEmailFailed;
}

const DOMAIN_CASE_CODES = ["DOMAIN_MISMATCH", "FREE_EMAIL_SENDER"];
const UPLOADER_CASE_CODES = [
  "FILE_SEEN_ON_OTHER_ACCOUNT",
  "FINGERPRINT_SEEN_ON_OTHER_ACCOUNT",
  "CODE_CLAIMED_BY_OTHER_CANDIDATE",
];

/** SPEC 6.5: picks who an automatic case targets when a proven failure comes with a strong signal. */
function pickAutoCaseTarget(checks: readonly OfferCheckItem[]): "uploader" | "domain" | null {
  const provenFailed = checks.some((c) => c.strength === "proven" && !c.passed);
  const strongFailed = new Set(
    checks.filter((c) => c.strength === "strong" && !c.passed).map((c) => c.code),
  );
  if (!provenFailed || strongFailed.size === 0) return null;
  const unknownCode = checks.some((c) => c.code === "OFFER_CODE_FOUND" && !c.passed);
  if (unknownCode || DOMAIN_CASE_CODES.some((code) => strongFailed.has(code))) return "domain";
  if (UPLOADER_CASE_CODES.some((code) => strongFailed.has(code))) return "uploader";
  return null;
}

/** Runs all deterministic proven, strong, and weak checks on a candidate submission. */
export function runSubmissionChecks(ctx: SubmissionCheckContext): {
  checks: OfferCheckItem[];
  fieldResults: Record<string, FieldVerificationResult>;
  verificationStatus: VerificationStatus;
  scamWarning: boolean;
  autoCaseTarget: "uploader" | "domain" | null;
} {
  const match = matchIssuerRecord(ctx);
  const checks = [...match.checks, ...collectSignalChecks(ctx, match.codeClaimedByOther)];

  return {
    checks,
    fieldResults: match.fieldResults,
    verificationStatus: computeVerificationStatus({
      offerStatus: ctx.offerStatus ?? "Offered",
      expiryDate: ctx.expiryDate,
      issuerMatched: match.issuerMatched,
      checks,
      now: ctx.now,
    }),
    scamWarning: hasScamWarning(checks, ctx.extraction.redFlags),
    autoCaseTarget: pickAutoCaseTarget(checks),
  };
}
