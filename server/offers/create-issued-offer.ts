import "server-only";
import { randomBytes } from "node:crypto";
import { encryptDocument } from "@/lib/crypto/document-encryption";
import {
  computeOfferFingerprint,
  SIGNED_PAYLOAD_VERSION,
  signOfferPayload,
} from "@/lib/crypto/offer-signature";
import { getEnv } from "@/lib/env";
import { allocateOfferCode } from "@/server/offers/allocate-offer-code";
import { generateOfferLetterPdf } from "@/server/offers/generate-letter-pdf";
import { document, offer } from "@/server/db/schema";
import type { AppDb } from "@/server/db";

export interface CreateIssuedOfferInput {
  orgId: string;
  issuerDomain: string;
  issuerName: string;
  batchId: string;
  issuedByMembershipId: string | null;
  candidateName: string;
  candidateEmail: string;
  candidateUserId?: string | null;
  role: string;
  location: string | null;
  annualCtc: number;
  annualFixed: number;
  annualVariable: number | null;
  offerDate: string;
  joiningDate: string | null;
  expiresOn: string | null;
  sendAfter: Date | null;
  sentAt?: Date | null;
  offerStatus?: "Offered" | "Accepted" | "Declined" | "Withdrawn" | "Joined";
  attachedPdfBuffer?: Buffer | null;
}

type DbTx = Pick<AppDb, "execute" | "insert">;

function signIssuedOffer(input: CreateIssuedOfferInput, code: string): string {
  return signOfferPayload(
    {
      version: SIGNED_PAYLOAD_VERSION,
      code,
      orgId: input.orgId,
      issuerDomain: input.issuerDomain,
      candidateName: input.candidateName,
      role: input.role,
      annualCtc: input.annualCtc,
      annualFixed: input.annualFixed,
      annualVariable: input.annualVariable,
      offerDate: input.offerDate,
      joiningDate: input.joiningDate,
      expiresOn: input.expiresOn,
    },
    getEnv().OFFERPRINT_SIGNING_PRIVATE_KEY,
  );
}

/** Uses the HR-attached PDF when present; otherwise renders the standard Offerprint letter. */
async function resolveLetterPdf(input: CreateIssuedOfferInput, code: string, verifyToken: string): Promise<Buffer> {
  if (input.attachedPdfBuffer) {
    return input.attachedPdfBuffer;
  }
  return generateOfferLetterPdf({
    code,
    verifyToken,
    issuerName: input.issuerName,
    issuerDomain: input.issuerDomain,
    candidateName: input.candidateName,
    candidateEmail: input.candidateEmail,
    role: input.role,
    location: input.location,
    annualCtc: input.annualCtc,
    annualFixed: input.annualFixed,
    annualVariable: input.annualVariable,
    offerDate: input.offerDate,
    joiningDate: input.joiningDate,
    expiresOn: input.expiresOn,
  });
}

/** Encrypts the letter and stores it as an org-owned issued_letter document. */
async function storeIssuedLetter(tx: DbTx, orgId: string, pdfBuffer: Buffer) {
  const encrypted = encryptDocument(pdfBuffer, getEnv().DOCUMENT_ENCRYPTION_KEY);
  const [doc] = await tx
    .insert(document)
    .values({
      ownerUserId: null,
      orgId,
      kind: "issued_letter",
      mime: "application/pdf",
      sizeBytes: pdfBuffer.length,
      sha256: encrypted.sha256,
      ciphertext: encrypted.ciphertext,
      iv: encrypted.iv,
      authTag: encrypted.authTag,
    })
    .returning({ id: document.id });
  return { documentId: doc.id, sha256: encrypted.sha256 };
}

/** Allocates an offer code, signs the canonical payload, generates/encrypts the PDF, and inserts the offer row. */
export async function createIssuedOfferRow(
  tx: DbTx,
  input: CreateIssuedOfferInput,
): Promise<{ id: string; code: string; verifyToken: string; letterDocumentId: string }> {
  const code = await allocateOfferCode(tx);
  const verifyToken = randomBytes(16).toString("base64url");
  const signature = signIssuedOffer(input, code);
  const fingerprint = computeOfferFingerprint({
    candidateName: input.candidateName,
    issuerDomain: input.issuerDomain,
    role: input.role,
    annualCtc: input.annualCtc,
    offerDate: input.offerDate,
  });

  const pdfBuffer = await resolveLetterPdf(input, code, verifyToken);
  const letter = await storeIssuedLetter(tx, input.orgId, pdfBuffer);

  const [created] = await tx
    .insert(offer)
    .values({
      code,
      verifyToken,
      source: "issued",
      orgId: input.orgId,
      issuerDomain: input.issuerDomain,
      issuerNameAtIssue: input.issuerName,
      batchId: input.batchId,
      issuedByMembershipId: input.issuedByMembershipId,
      candidateUserId: input.candidateUserId ?? null,
      candidateEmail: input.candidateEmail.trim().toLowerCase(),
      candidateName: input.candidateName.trim(),
      role: input.role.trim(),
      location: input.location?.trim() || null,
      annualCtc: input.annualCtc,
      annualFixed: input.annualFixed,
      annualVariable: input.annualVariable,
      offerDate: input.offerDate,
      joiningDate: input.joiningDate,
      expiresOn: input.expiresOn,
      offerStatus: input.offerStatus ?? "Offered",
      verificationStatus: "Verified",
      signature,
      signedPayloadVersion: SIGNED_PAYLOAD_VERSION,
      letterDocumentId: letter.documentId,
      letterSha256: letter.sha256,
      sendAfter: input.sendAfter,
      sentAt: input.sentAt ?? null,
      fingerprint,
    })
    .returning({ id: offer.id });

  return { id: created.id, code, verifyToken, letterDocumentId: letter.documentId };
}
