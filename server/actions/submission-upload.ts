"use server";

import { createHash } from "node:crypto";
import { and, eq } from "drizzle-orm";
import { extractOfferLetterWithAi } from "@/lib/ai/client";
import type { OfferLetterExtraction } from "@/lib/ai/schemas";
import { validateUploadedFile } from "@/lib/documents/validate-file";
import { isSanctionRestrictive } from "@/lib/permissions";
import { getSessionContext, type ActionResult } from "@/server/auth/guards";
import { getDb } from "@/server/db";
import { submission } from "@/server/db/schema";
import { storeEncryptedDocument } from "@/server/documents/store";
import { checkRateLimit } from "@/server/rate-limit";

export interface ExtractedUploadDraft {
  documentId: string;
  fileSha256: string;
  pdfTextLayer: string;
  extraction: OfferLetterExtraction;
  alreadyUploadedSubmissionId?: string;
}

const EMPTY_EXTRACTION: OfferLetterExtraction = {
  issuerName: null,
  issuerEmail: null,
  issuerWebsite: null,
  offerCode: null,
  candidateName: null,
  candidateEmail: null,
  role: null,
  location: null,
  annualCtc: null,
  annualFixed: null,
  annualVariable: null,
  offerDate: null,
  joiningDate: null,
  expiryDate: null,
  signatoryName: null,
  signatoryTitle: null,
  redFlags: [],
  notes: [],
  documentText: "",
};

/** Reads the PDF text layer (first 12000 characters) for the prompt-injection and scam-language scans; empty when unreadable. */
async function readPdfTextLayer(buffer: Buffer): Promise<string> {
  try {
    const { extractText } = await import("unpdf");
    const textRes = await extractText(new Uint8Array(buffer), { mergePages: true });
    return (textRes.text ?? "").slice(0, 12000);
  } catch {
    return "";
  }
}

/** Uploads an offer letter, checks magic bytes, encrypts it, and runs Gemini extraction. */
export async function uploadAndExtractAction(
  _prev: ActionResult<ExtractedUploadDraft> | null,
  formData: FormData,
): Promise<ActionResult<ExtractedUploadDraft>> {
  const ctx = await getSessionContext();
  if (!ctx || ctx.user.kind !== "candidate") {
    return { ok: false, error: { code: "FORBIDDEN", message: "Candidate login required." } };
  }

  if (ctx.sanctions.some((s) => isSanctionRestrictive(s))) {
    return {
      ok: false,
      error: {
        code: "SANCTIONED",
        message: "Uploading is restricted on your account while a review or sanction is active.",
      },
    };
  }

  const rl = await checkRateLimit("upload", ctx.user.id);
  if (!rl.allowed) {
    return {
      ok: false,
      error: { code: "RATE_LIMITED", message: "Too many uploads. Wait a few minutes." },
    };
  }

  const file = formData.get("letterFile");
  if (!(file instanceof File) || file.size === 0) {
    return {
      ok: false,
      error: { code: "MISSING_FILE", message: "Select a PDF, PNG, JPEG, or WebP file under 2 MB." },
    };
  }

  const buffer = Buffer.from(await file.arrayBuffer());
  const valid = validateUploadedFile(buffer);
  if (!valid.ok) {
    return { ok: false, error: { code: "INVALID_FILE", message: valid.message } };
  }

  const fileSha256 = createHash("sha256").update(buffer).digest("hex");
  const [existing] = await getDb()
    .select({ id: submission.id })
    .from(submission)
    .where(and(eq(submission.uploaderUserId, ctx.user.id), eq(submission.fileSha256, fileSha256)))
    .limit(1);

  if (existing) {
    return {
      ok: true,
      data: {
        documentId: "",
        fileSha256,
        pdfTextLayer: "",
        extraction: EMPTY_EXTRACTION,
        alreadyUploadedSubmissionId: existing.id,
      },
    };
  }

  const pdfTextLayer = valid.mime === "application/pdf" ? await readPdfTextLayer(buffer) : "";

  const aiRes = await extractOfferLetterWithAi({
    fileBytes: buffer,
    mimeType: valid.mime,
    fileSha256,
  });
  if (!aiRes.ok) {
    return { ok: false, error: { code: aiRes.error.code, message: aiRes.error.message } };
  }

  const stored = await storeEncryptedDocument({
    file,
    kind: "offer_letter",
    ownerUserId: ctx.user.id,
    orgId: null,
  });
  if (!stored.ok) {
    return { ok: false, error: { code: "STORE_FAILED", message: stored.message } };
  }

  return {
    ok: true,
    data: { documentId: stored.documentId, fileSha256, pdfTextLayer, extraction: aiRes.data },
  };
}
