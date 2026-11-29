import { createHash, createPrivateKey, createPublicKey, sign, verify } from "node:crypto";
import { canonicalJson } from "@/lib/crypto/audit-chain";

export const SIGNED_PAYLOAD_VERSION = 1;

export interface OfferSignaturePayload {
  version: number;
  code: string;
  orgId: string;
  issuerDomain: string;
  candidateName: string;
  role: string;
  annualCtc: number;
  annualFixed: number;
  annualVariable: number | null;
  offerDate: string;
  joiningDate: string | null;
  expiresOn: string | null;
}

/** Builds the canonical JSON string for an offer's Ed25519 signature payload. */
export function buildCanonicalOfferPayload(payload: OfferSignaturePayload): string {
  return canonicalJson({
    version: payload.version,
    code: payload.code,
    orgId: payload.orgId,
    issuerDomain: payload.issuerDomain.trim().toLowerCase(),
    candidateName: payload.candidateName.trim(),
    role: payload.role.trim(),
    annualCtc: payload.annualCtc,
    annualFixed: payload.annualFixed,
    annualVariable: payload.annualVariable,
    offerDate: payload.offerDate,
    joiningDate: payload.joiningDate,
    expiresOn: payload.expiresOn,
  });
}

/** Signs an offer payload with the platform Ed25519 private key (PKCS8 DER base64). */
export function signOfferPayload(
  payload: OfferSignaturePayload,
  privateKeyBase64: string,
): string {
  const key = createPrivateKey({
    key: Buffer.from(privateKeyBase64, "base64"),
    format: "der",
    type: "pkcs8",
  });
  const message = Buffer.from(buildCanonicalOfferPayload(payload), "utf8");
  return sign(null, message, key).toString("base64url");
}

/** Verifies an offer's Ed25519 signature against the public key (SPKI DER base64). */
export function verifyOfferSignature(
  payload: OfferSignaturePayload,
  signatureBase64Url: string,
  publicKeyBase64: string,
): boolean {
  try {
    const key = createPublicKey({
      key: Buffer.from(publicKeyBase64, "base64"),
      format: "der",
      type: "spki",
    });
    const message = Buffer.from(buildCanonicalOfferPayload(payload), "utf8");
    const sig = Buffer.from(signatureBase64Url, "base64url");
    return verify(null, message, key, sig);
  } catch {
    return false;
  }
}

/** Normalizes a candidate name for duplicate-offer fingerprint comparison. */
export function normalizeName(name: string): string {
  return name.trim().toLowerCase().replace(/\s+/g, " ");
}

/** Computes the SHA-256 duplicate-detection fingerprint for an offer. */
export function computeOfferFingerprint(input: {
  candidateName: string;
  issuerDomain: string;
  role: string;
  annualCtc: number;
  offerDate: string;
}): string {
  const canonical = canonicalJson({
    candidateName: normalizeName(input.candidateName),
    issuerDomain: input.issuerDomain.trim().toLowerCase(),
    role: input.role.trim().toLowerCase().replace(/\s+/g, " "),
    annualCtc: input.annualCtc,
    offerDate: input.offerDate,
  });
  return createHash("sha256").update(canonical, "utf8").digest("hex");
}
