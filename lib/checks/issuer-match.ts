import { normalizeName } from "@/lib/crypto/offer-signature";
import type {
  FieldVerificationResult,
  OfferCheckItem,
  SubmissionCheckContext,
} from "./types";

export interface IssuerMatchResult {
  checks: OfferCheckItem[];
  fieldResults: Record<string, FieldVerificationResult>;
  issuerMatched: boolean;
  codeClaimedByOther: boolean;
}

function verdict(matches: boolean): FieldVerificationResult {
  return matches ? "verified" : "mismatch";
}

function unverifiedFields(): Record<string, FieldVerificationResult> {
  return {
    issuerName: "unverified",
    candidateName: "unverified",
    role: "unverified",
    annualCtc: "unverified",
    annualFixed: "unverified",
    annualVariable: "unverified",
    offerDate: "unverified",
    joiningDate: "unverified",
  };
}

function offerCodeCheck(
  ctx: SubmissionCheckContext,
  issued: SubmissionCheckContext["matchedByCodeOffer"],
): OfferCheckItem[] {
  if (!ctx.offerCode) return [];
  return [
    {
      code: "OFFER_CODE_FOUND",
      strength: "proven",
      passed: issued !== null,
      detail: issued
        ? `Offer code ${ctx.offerCode} exists in issuer records.`
        : `Offer code ${ctx.offerCode} was not found in Offerprint records.`,
      evidenceIds: issued ? [issued.id] : [],
    },
  ];
}

function compareFields(
  issued: NonNullable<SubmissionCheckContext["matchedByCodeOffer"]>,
  ctx: SubmissionCheckContext,
): { fieldResults: Record<string, FieldVerificationResult>; allMatch: boolean } {
  const match = {
    candidateName: normalizeName(issued.candidateName ?? "") === normalizeName(ctx.candidateName),
    role: normalizeName(issued.role) === normalizeName(ctx.role),
    annualCtc: issued.annualCtc === ctx.annualCtc,
    annualFixed: issued.annualFixed === ctx.annualFixed,
    annualVariable: (issued.annualVariable ?? 0) === (ctx.annualVariable ?? 0),
    offerDate: issued.offerDate === ctx.offerDate,
    joiningDate: (issued.joiningDate ?? null) === (ctx.joiningDate ?? null),
  };
  const issuerNameMatch =
    normalizeName(issued.issuerNameAtIssue) ===
    normalizeName(ctx.issuerName ?? issued.issuerNameAtIssue);

  const fieldResults = unverifiedFields();
  fieldResults.issuerName = verdict(issuerNameMatch);
  for (const [field, matches] of Object.entries(match)) {
    fieldResults[field] = verdict(matches);
  }
  return { fieldResults, allMatch: Object.values(match).every(Boolean) };
}

/** Compares the extracted letter with the issuer's record and builds the proven checks for it. */
export function matchIssuerRecord(ctx: SubmissionCheckContext): IssuerMatchResult {
  const issued = ctx.matchedByCodeOffer;
  const checks = offerCodeCheck(ctx, issued);
  const codeClaimedByOther =
    issued !== null &&
    issued.candidateUserId !== null &&
    issued.candidateUserId !== ctx.uploaderUserId;

  if (!issued || codeClaimedByOther) {
    return { checks, fieldResults: unverifiedFields(), issuerMatched: false, codeClaimedByOther };
  }

  const { fieldResults, allMatch } = compareFields(issued, ctx);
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

  return {
    checks,
    fieldResults,
    issuerMatched: allMatch && issued.signatureValid,
    codeClaimedByOther,
  };
}
