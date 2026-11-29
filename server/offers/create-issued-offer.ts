import "server-only";
import { randomBytes } from "node:crypto";
import { sql } from "drizzle-orm";
import { encryptDocument } from "@/lib/crypto/document-encryption";
import {
  computeOfferFingerprint,
  SIGNED_PAYLOAD_VERSION,
  signOfferPayload,
} from "@/lib/crypto/offer-signature";
import { getEnv } from "@/lib/env";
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

/** Allocates an offer code, signs the canonical payload, generates/encrypts the PDF, and inserts the offer row. */
export async function createIssuedOfferRow(
  tx: DbTx,
  input: CreateIssuedOfferInput,
): Promise<{ id: string; code: string; verifyToken: string; letterDocumentId: string }> {
  const seqResult = await tx.execute(sql`SELECT nextval('offer_code_seq')::bigint AS n`);
  const seqNum = Number((seqResult.rows[0] as { n: string | number } | undefined)?.n ?? 1);
  const year = new Date().getUTCFullYear();
  const code = `OP-${year}-${String(seqNum).padStart(6, "0")}`;
  const verifyToken = randomBytes(16).toString("base64url");

  const env = getEnv();
  const signature = signOfferPayload(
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
    env.OFFERPRINT_SIGNING_PRIVATE_KEY,
  );

  const fingerprint = computeOfferFingerprint({
    candidateName: input.candidateName,
    issuerDomain: input.issuerDomain,
    role: input.role,
    annualCtc: input.annualCtc,
    offerDate: input.offerDate,
  });

  const pdfBuffer =
    input.attachedPdfBuffer ??
    (await generateOfferLetterPdf({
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
    }));

  const encrypted = encryptDocument(pdfBuffer, env.DOCUMENT_ENCRYPTION_KEY);
  const [doc] = await tx
    .insert(document)
    .values({
      ownerUserId: null,
      orgId: input.orgId,
      kind: "issued_letter",
      mime: "application/pdf",
      sizeBytes: pdfBuffer.length,
      sha256: encrypted.sha256,
      ciphertext: encrypted.ciphertext,
      iv: encrypted.iv,
      authTag: encrypted.authTag,
    })
    .returning({ id: document.id });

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
      letterDocumentId: doc.id,
      letterSha256: encrypted.sha256,
      sendAfter: input.sendAfter,
      sentAt: input.sentAt ?? null,
      fingerprint,
    })
    .returning({ id: offer.id });

  return {
    id: created.id,
    code,
    verifyToken,
    letterDocumentId: doc.id,
  };
}
