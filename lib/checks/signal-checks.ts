import { detectAiInstructions } from "@/lib/ai/detect-ai-instructions";
import { CTC_OUTLIER_MIN_POINTS } from "@/lib/constants";
import { classifyEmailDomain, extractRegistrableDomain } from "@/lib/domains/classify-email-domain";
import type { OfferCheckItem, SubmissionCheckContext } from "./types";

type CheckBuilder = (ctx: SubmissionCheckContext, codeClaimedByOther: boolean) => OfferCheckItem[];

function failed(
  code: string,
  strength: OfferCheckItem["strength"],
  detail: string,
  evidenceIds: string[] = [],
): OfferCheckItem {
  return { code, strength, passed: false, detail, evidenceIds };
}

const issuerRejected: CheckBuilder = (ctx) =>
  ctx.issuerRejectedReason === null
    ? []
    : [failed("ISSUER_REJECTED", "proven", `The company rejected this submission: ${ctx.issuerRejectedReason}`)];

const duplicateFile: CheckBuilder = (ctx) =>
  ctx.fileSeenOnOtherAccountOfferIds.length === 0
    ? []
    : [
        failed(
          "FILE_SEEN_ON_OTHER_ACCOUNT",
          "strong",
          "This exact file was already uploaded by a different account.",
          ctx.fileSeenOnOtherAccountOfferIds,
        ),
      ];

const duplicateFingerprint: CheckBuilder = (ctx) =>
  ctx.fingerprintSeenOnOtherAccountOfferIds.length === 0
    ? []
    : [
        failed(
          "FINGERPRINT_SEEN_ON_OTHER_ACCOUNT",
          "strong",
          "An offer with the same candidate, company, role, CTC, and date exists on another account.",
          ctx.fingerprintSeenOnOtherAccountOfferIds,
        ),
      ];

const claimedByOther: CheckBuilder = (ctx, codeClaimedByOther) =>
  codeClaimedByOther && ctx.matchedByCodeOffer
    ? [
        failed(
          "CODE_CLAIMED_BY_OTHER_CANDIDATE",
          "strong",
          "This offer code belongs to an offer issued to a different candidate.",
          [ctx.matchedByCodeOffer.id],
        ),
      ]
    : [];

const domainMismatch: CheckBuilder = (ctx) => {
  const senderDomain =
    extractRegistrableDomain(ctx.issuerEmail ?? "") ??
    extractRegistrableDomain(ctx.issuerWebsite ?? "");
  if (!ctx.nameMatchedOrgDomain || !senderDomain || senderDomain === ctx.nameMatchedOrgDomain) {
    return [];
  }
  return [
    failed(
      "DOMAIN_MISMATCH",
      "strong",
      `Letter names ${ctx.issuerName ?? "a verified company"}, but uses domain ${senderDomain} instead of ${ctx.nameMatchedOrgDomain}.`,
    ),
  ];
};

const freeEmailSender: CheckBuilder = (ctx) => {
  if (!ctx.issuerEmail) return [];
  const kind = classifyEmailDomain(ctx.issuerEmail).kind;
  if (kind !== "free" && kind !== "disposable") return [];
  return [
    failed(
      "FREE_EMAIL_SENDER",
      "strong",
      `Sender email ${ctx.issuerEmail} uses a free or disposable provider.`,
    ),
  ];
};

const issuerUnverified: CheckBuilder = (ctx) => {
  const org = ctx.matchedIssuerOrg;
  if (!ctx.domainBlocklisted && !(org && org.status !== "verified")) return [];
  return [
    failed(
      "ISSUER_UNVERIFIED_OR_SUSPENDED",
      "strong",
      ctx.domainBlocklisted
        ? "This sender domain is blocklisted on Offerprint."
        : `Issuer organization status is ${org?.status ?? "unverified"}.`,
      org ? [org.id] : [],
    ),
  ];
};

const ctcSumMismatch: CheckBuilder = (ctx) =>
  ctx.annualFixed + (ctx.annualVariable ?? 0) === ctx.annualCtc
    ? []
    : [failed("CTC_SUM_MISMATCH", "strong", "Fixed + variable does not equal the annual CTC on the letter.")];

const aiInstructions: CheckBuilder = (ctx) => {
  const scan = detectAiInstructions({
    pdfTextLayer: ctx.pdfTextLayer,
    documentText: ctx.extraction.documentText,
    extractedStrings: [
      ctx.extraction.issuerName,
      ctx.extraction.role,
      ctx.extraction.candidateName,
      ...ctx.extraction.notes,
    ],
  });
  const flaggedByModel = ctx.extraction.redFlags.some((f) => f.type === "instructions_to_ai");
  return scan.detected || flaggedByModel
    ? [failed("AI_INSTRUCTIONS_IN_DOCUMENT", "strong", "Letter contains instructions aimed at AI.")]
    : [];
};

const scamLanguage: CheckBuilder = (ctx) => {
  const flags = ctx.extraction.redFlags.filter((f) => f.type !== "instructions_to_ai");
  return flags.length === 0
    ? []
    : [failed("SCAM_LANGUAGE", "weak", flags.map((f) => `${f.type}: "${f.quote}"`).join("; "))];
};

const ctcOutlier: CheckBuilder = (ctx) => {
  const stats = ctx.roleMedianCtc;
  if (!stats || stats.count < CTC_OUTLIER_MIN_POINTS || stats.median <= 0) return [];
  const outside = ctx.annualCtc > stats.median * 2 || ctx.annualCtc < stats.median * 0.5;
  return outside
    ? [failed("CTC_OUTLIER", "weak", "Annual CTC is far outside the verified range for this role.")]
    : [];
};

const BUILDERS: readonly CheckBuilder[] = [
  issuerRejected,
  duplicateFile,
  duplicateFingerprint,
  claimedByOther,
  domainMismatch,
  freeEmailSender,
  issuerUnverified,
  ctcSumMismatch,
  aiInstructions,
  scamLanguage,
  ctcOutlier,
];

/** Builds every strong and weak check plus the issuer rejection, in the order they are shown. */
export function collectSignalChecks(
  ctx: SubmissionCheckContext,
  codeClaimedByOther: boolean,
): OfferCheckItem[] {
  return BUILDERS.flatMap((build) => build(ctx, codeClaimedByOther));
}
