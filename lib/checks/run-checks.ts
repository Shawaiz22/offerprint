import { detectAiInstructions } from "@/lib/ai/detect-ai-instructions";
import type { OfferLetterExtraction } from "@/lib/ai/schemas";
import { normalizeName } from "@/lib/crypto/offer-signature";
import { classifyEmailDomain, extractRegistrableDomain } from "@/lib/domains/classify-email-domain";
import { CTC_OUTLIER_MIN_POINTS } from "@/lib/constants";
import type { OfferStatus, VerificationStatus } from "@/lib/offers/status-rules";

export type CheckStrength = "proven" | "strong" | "weak";
export type FieldVerificationResult = "verified" | "mismatch" | "unverified";

export interface OfferCheckItem {
  code: string;
  strength: CheckStrength;
  passed: boolean;
  detail: string;
  evidenceIds: string[];
}

export interface IssuedOfferForCheck {
  id: string;
  code: string;
  orgId: string | null;
  issuerDomain: string;
  issuerNameAtIssue: string;
  candidateUserId: string | null;
  candidateEmail: string | null;
  candidateName: string | null;
  role: string;
  annualCtc: number;
  annualFixed: number;
  annualVariable: number | null;
  offerDate: string;
  joiningDate: string | null;
  signatureValid: boolean;
}

export interface SubmissionCheckContext {
  uploaderUserId: string;
  candidateName: string;
  role: string;
  annualCtc: number;
  annualFixed: number;
  annualVariable: number | null;
  offerDate: string;
  joiningDate: string | null;
  expiryDate: string | null;
  offerCode: string | null;
  issuerName: string | null;
  issuerEmail: string | null;
  issuerWebsite: string | null;
  offerStatus?: OfferStatus;
  pdfTextLayer?: string;
  extraction: OfferLetterExtraction;
  matchedByCodeOffer: IssuedOfferForCheck | null;
  matchedIssuerOrg: {
    id: string;
    displayName: string;
    primaryDomain: string;
    status: string;
  } | null;
  domainBlocklisted: boolean;
  nameMatchedOrgDomain: string | null;
  fileSeenOnOtherAccountOfferIds: string[];
  fingerprintSeenOnOtherAccountOfferIds: string[];
  issuerRejectedReason: string | null;
  roleMedianCtc?: { median: number; count: number } | null;
  now?: Date;
}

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

/** Runs all deterministic proven, strong, and weak checks on a candidate submission. */
export function runSubmissionChecks(ctx: SubmissionCheckContext): {
  checks: OfferCheckItem[];
  fieldResults: Record<string, FieldVerificationResult>;
  verificationStatus: VerificationStatus;
  scamWarning: boolean;
  autoCaseTarget: "uploader" | "domain" | null;
} {
  const checks: OfferCheckItem[] = [];
  const fieldResults: Record<string, FieldVerificationResult> = {
    issuerName: "unverified",
    candidateName: "unverified",
    role: "unverified",
    annualCtc: "unverified",
    annualFixed: "unverified",
    annualVariable: "unverified",
    offerDate: "unverified",
    joiningDate: "unverified",
  };

  const issued = ctx.matchedByCodeOffer;
  const codeClaimedByOther =
    issued !== null &&
    issued.candidateUserId !== null &&
    issued.candidateUserId !== ctx.uploaderUserId;

  if (ctx.offerCode) {
    checks.push({
      code: "OFFER_CODE_FOUND",
      strength: "proven",
      passed: issued !== null,
      detail: issued
        ? `Offer code ${ctx.offerCode} exists in issuer records.`
        : `Offer code ${ctx.offerCode} was not found in Offerprint records.`,
      evidenceIds: issued ? [issued.id] : [],
    });
  }

  let issuerMatched = false;
  if (issued && !codeClaimedByOther) {
    const nameMatch = normalizeName(issued.candidateName ?? "") === normalizeName(ctx.candidateName);
    const roleMatch = normalizeName(issued.role) === normalizeName(ctx.role);
    const ctcMatch = issued.annualCtc === ctx.annualCtc;
    const fixedMatch = issued.annualFixed === ctx.annualFixed;
    const variableMatch = (issued.annualVariable ?? 0) === (ctx.annualVariable ?? 0);
    const offerDateMatch = issued.offerDate === ctx.offerDate;
    const joiningMatch = (issued.joiningDate ?? null) === (ctx.joiningDate ?? null);

    fieldResults.issuerName =
      normalizeName(issued.issuerNameAtIssue) === normalizeName(ctx.issuerName ?? issued.issuerNameAtIssue)
        ? "verified"
        : "mismatch";
    fieldResults.candidateName = nameMatch ? "verified" : "mismatch";
    fieldResults.role = roleMatch ? "verified" : "mismatch";
    fieldResults.annualCtc = ctcMatch ? "verified" : "mismatch";
    fieldResults.annualFixed = fixedMatch ? "verified" : "mismatch";
    fieldResults.annualVariable = variableMatch ? "verified" : "mismatch";
    fieldResults.offerDate = offerDateMatch ? "verified" : "mismatch";
    fieldResults.joiningDate = joiningMatch ? "verified" : "mismatch";

    const allMatch =
      nameMatch && roleMatch && ctcMatch && fixedMatch && variableMatch && offerDateMatch && joiningMatch;

    checks.push({
      code: "FIELDS_MATCH_ISSUER",
      strength: "proven",
      passed: allMatch,
      detail: allMatch
        ? "All extracted fields match the issuer record."
        : "One or more fields do not match the issuer record.",
      evidenceIds: [issued.id],
    });

    checks.push({
      code: "SIGNATURE_VALID",
      strength: "proven",
      passed: issued.signatureValid,
      detail: issued.signatureValid
        ? "Ed25519 signature over the issued offer is valid."
        : "Offer signature could not be verified.",
      evidenceIds: [issued.id],
    });

    issuerMatched = allMatch && issued.signatureValid;
  }

  if (ctx.issuerRejectedReason !== null) {
    checks.push({
      code: "ISSUER_REJECTED",
      strength: "proven",
      passed: false,
      detail: `The company rejected this submission: ${ctx.issuerRejectedReason}`,
      evidenceIds: [],
    });
  }

  if (ctx.fileSeenOnOtherAccountOfferIds.length > 0) {
    checks.push({
      code: "FILE_SEEN_ON_OTHER_ACCOUNT",
      strength: "strong",
      passed: false,
      detail: "This exact file was already uploaded by a different account.",
      evidenceIds: ctx.fileSeenOnOtherAccountOfferIds,
    });
  }

  if (ctx.fingerprintSeenOnOtherAccountOfferIds.length > 0) {
    checks.push({
      code: "FINGERPRINT_SEEN_ON_OTHER_ACCOUNT",
      strength: "strong",
      passed: false,
      detail: "An offer with the same candidate, company, role, CTC, and date exists on another account.",
      evidenceIds: ctx.fingerprintSeenOnOtherAccountOfferIds,
    });
  }

  if (codeClaimedByOther && issued) {
    checks.push({
      code: "CODE_CLAIMED_BY_OTHER_CANDIDATE",
      strength: "strong",
      passed: false,
      detail: "This offer code belongs to an offer issued to a different candidate.",
      evidenceIds: [issued.id],
    });
  }

  const senderDomain =
    extractRegistrableDomain(ctx.issuerEmail ?? "") ??
    extractRegistrableDomain(ctx.issuerWebsite ?? "");

  if (
    ctx.nameMatchedOrgDomain &&
    senderDomain &&
    senderDomain !== ctx.nameMatchedOrgDomain
  ) {
    checks.push({
      code: "DOMAIN_MISMATCH",
      strength: "strong",
      passed: false,
      detail: `Letter names ${ctx.issuerName ?? "a verified company"}, but uses domain ${senderDomain} instead of ${ctx.nameMatchedOrgDomain}.`,
      evidenceIds: [],
    });
  }

  if (ctx.issuerEmail) {
    const emailClass = classifyEmailDomain(ctx.issuerEmail);
    if (emailClass.kind === "free" || emailClass.kind === "disposable") {
      checks.push({
        code: "FREE_EMAIL_SENDER",
        strength: "strong",
        passed: false,
        detail: `Sender email ${ctx.issuerEmail} uses a free or disposable provider.`,
        evidenceIds: [],
      });
    }
  }

  if (
    ctx.domainBlocklisted ||
    (ctx.matchedIssuerOrg && ctx.matchedIssuerOrg.status !== "verified")
  ) {
    checks.push({
      code: "ISSUER_UNVERIFIED_OR_SUSPENDED",
      strength: "strong",
      passed: false,
      detail: ctx.domainBlocklisted
        ? "This sender domain is blocklisted on Offerprint."
        : `Issuer organization status is ${ctx.matchedIssuerOrg?.status ?? "unverified"}.`,
      evidenceIds: ctx.matchedIssuerOrg ? [ctx.matchedIssuerOrg.id] : [],
    });
  }

  if (ctx.annualFixed + (ctx.annualVariable ?? 0) !== ctx.annualCtc) {
    checks.push({
      code: "CTC_SUM_MISMATCH",
      strength: "strong",
      passed: false,
      detail: "Fixed + variable does not equal the annual CTC on the letter.",
      evidenceIds: [],
    });
  }

  const injectionScan = detectAiInstructions({
    pdfTextLayer: ctx.pdfTextLayer,
    documentText: ctx.extraction.documentText,
    extractedStrings: [
      ctx.extraction.issuerName,
      ctx.extraction.role,
      ctx.extraction.candidateName,
      ...ctx.extraction.notes,
    ],
  });
  const aiFlaggedInjection = ctx.extraction.redFlags.some(
    (f) => f.type === "instructions_to_ai",
  );
  if (injectionScan.detected || aiFlaggedInjection) {
    checks.push({
      code: "AI_INSTRUCTIONS_IN_DOCUMENT",
      strength: "strong",
      passed: false,
      detail: "Letter contains instructions aimed at AI.",
      evidenceIds: [],
    });
  }

  const scamFlags = ctx.extraction.redFlags.filter((f) => f.type !== "instructions_to_ai");
  if (scamFlags.length > 0) {
    checks.push({
      code: "SCAM_LANGUAGE",
      strength: "weak",
      passed: false,
      detail: scamFlags.map((f) => `${f.type}: "${f.quote}"`).join("; "),
      evidenceIds: [],
    });
  }

  if (ctx.roleMedianCtc && ctx.roleMedianCtc.count >= CTC_OUTLIER_MIN_POINTS) {
    const med = ctx.roleMedianCtc.median;
    if (med > 0 && (ctx.annualCtc > med * 2 || ctx.annualCtc < med * 0.5)) {
      checks.push({
        code: "CTC_OUTLIER",
        strength: "weak",
        passed: false,
        detail: "Annual CTC is far outside the verified range for this role.",
        evidenceIds: [],
      });
    }
  }

  const verificationStatus = computeVerificationStatus({
    offerStatus: ctx.offerStatus ?? "Offered",
    expiryDate: ctx.expiryDate,
    issuerMatched,
    checks,
    now: ctx.now,
  });

  const scamWarning = hasScamWarning(checks, ctx.extraction.redFlags);

  // SPEC 6.5: Automatic cases when a proven failure comes with a strong signal
  const provenFailed = checks.some((c) => c.strength === "proven" && !c.passed);
  const strongFailedCodes = new Set(
    checks.filter((c) => c.strength === "strong" && !c.passed).map((c) => c.code),
  );
  let autoCaseTarget: "uploader" | "domain" | null = null;
  if (provenFailed && strongFailedCodes.size > 0) {
    if (
      strongFailedCodes.has("DOMAIN_MISMATCH") ||
      strongFailedCodes.has("FREE_EMAIL_SENDER") ||
      checks.some((c) => c.code === "OFFER_CODE_FOUND" && !c.passed)
    ) {
      autoCaseTarget = "domain";
    } else if (
      strongFailedCodes.has("FILE_SEEN_ON_OTHER_ACCOUNT") ||
      strongFailedCodes.has("FINGERPRINT_SEEN_ON_OTHER_ACCOUNT") ||
      strongFailedCodes.has("CODE_CLAIMED_BY_OTHER_CANDIDATE")
    ) {
      autoCaseTarget = "uploader";
    }
  }

  return {
    checks,
    fieldResults,
    verificationStatus,
    scamWarning,
    autoCaseTarget,
  };
}
