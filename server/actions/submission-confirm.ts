"use server";

import { redirect } from "next/navigation";
import { explainChecksWithAi } from "@/lib/ai/client";
import { offerLetterExtractionSchema, type OfferLetterExtraction } from "@/lib/ai/schemas";
import { runSubmissionChecks } from "@/lib/checks/run-checks";
import { computeOfferFingerprint } from "@/lib/crypto/offer-signature";
import { extractRegistrableDomain } from "@/lib/domains/classify-email-domain";
import { getSessionContext, type ActionResult } from "@/server/auth/guards";
import {
  confirmSubmissionSchema,
  readConfirmForm,
  type ConfirmedSubmissionFields,
} from "@/server/submissions/confirm-schema";
import { gatherSubmissionLookups } from "@/server/submissions/gather-check-inputs";
import { persistSubmission } from "@/server/submissions/persist-submission";

function parseExtraction(json: string): OfferLetterExtraction | null {
  try {
    return offerLetterExtractionSchema.parse(JSON.parse(json));
  } catch {
    return null;
  }
}

/** Lower-cases and trims the issuer fields and derives the issuer domain and duplicate fingerprint. */
function normalizeIssuer(confirmed: ConfirmedSubmissionFields) {
  const issuerEmail = confirmed.issuerEmail?.trim().toLowerCase() || null;
  const issuerWebsite = confirmed.issuerWebsite?.trim() || null;
  const offerCode = confirmed.offerCode?.trim().toUpperCase() || null;
  const issuerDomain =
    extractRegistrableDomain(issuerEmail ?? "") ??
    extractRegistrableDomain(issuerWebsite ?? "") ??
    "unknown.invalid";
  const fingerprint = computeOfferFingerprint({
    candidateName: confirmed.candidateName,
    issuerDomain,
    role: confirmed.role,
    annualCtc: confirmed.annualCtc,
    offerDate: confirmed.offerDate,
  });
  return { issuerDomain, issuerEmail, issuerWebsite, offerCode, fingerprint };
}

/** Asks Gemini to explain the computed checks; returns null when the call fails so the page can offer a retry. */
async function explainCheckResult(checkResult: ReturnType<typeof runSubmissionChecks>) {
  const res = await explainChecksWithAi({
    verificationStatus: checkResult.verificationStatus,
    checks: checkResult.checks.map((c) => ({
      code: c.code,
      strength: c.strength,
      passed: c.passed,
      detail: c.detail,
    })),
    fieldResults: checkResult.fieldResults,
  });
  return res.ok ? res.data : null;
}

/** Confirms extracted fields, runs deterministic checks, creates submission/request/auto-case, and gets AI explanation. */
export async function confirmSubmissionAction(
  _prev: ActionResult<{ submissionId: string }> | null,
  formData: FormData,
): Promise<ActionResult<{ submissionId: string }>> {
  const ctx = await getSessionContext();
  if (!ctx || ctx.user.kind !== "candidate") {
    return { ok: false, error: { code: "FORBIDDEN", message: "Candidate login required." } };
  }

  const parsed = confirmSubmissionSchema.safeParse(readConfirmForm(formData));
  if (!parsed.success) {
    return {
      ok: false,
      error: {
        code: "VALIDATION_ERROR",
        message: parsed.error.issues[0]?.message ?? "Check all confirmed offer fields.",
      },
    };
  }
  const confirmed = parsed.data;

  const extraction = parseExtraction(confirmed.extractionJson);
  if (!extraction) {
    return { ok: false, error: { code: "INVALID_EXTRACTION", message: "Invalid extraction payload." } };
  }

  const normalized = normalizeIssuer(confirmed);
  const { issuerDomain, issuerEmail, issuerWebsite, offerCode, fingerprint } = normalized;

  const lookups = await gatherSubmissionLookups({
    uploaderUserId: ctx.user.id,
    issuerDomain,
    issuerName: confirmed.issuerName,
    offerCode,
    fileSha256: confirmed.fileSha256,
    fingerprint,
  });

  const checkResult = runSubmissionChecks({
    uploaderUserId: ctx.user.id,
    candidateName: confirmed.candidateName,
    role: confirmed.role,
    annualCtc: confirmed.annualCtc,
    annualFixed: confirmed.annualFixed,
    annualVariable: confirmed.annualVariable,
    offerDate: confirmed.offerDate,
    joiningDate: confirmed.joiningDate || null,
    expiryDate: confirmed.expiryDate || null,
    offerCode,
    issuerName: confirmed.issuerName,
    issuerEmail,
    issuerWebsite,
    pdfTextLayer: confirmed.pdfTextLayer,
    extraction,
    ...lookups,
    issuerRejectedReason: null,
  });

  const submissionId = await persistSubmission({
    uploader: { id: ctx.user.id, email: ctx.user.email },
    confirmed,
    extraction,
    checkResult,
    explanation: await explainCheckResult(checkResult),
    lookups,
    normalized,
  });

  redirect(`/submissions/${submissionId}`);
}
