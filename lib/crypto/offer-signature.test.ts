import { generateKeyPairSync } from "node:crypto";
import { describe, expect, it } from "vitest";
import {
  computeOfferFingerprint,
  SIGNED_PAYLOAD_VERSION,
  signOfferPayload,
  verifyOfferSignature,
  type OfferSignaturePayload,
} from "./offer-signature";

const { publicKey, privateKey } = generateKeyPairSync("ed25519");
const privBase64 = privateKey.export({ format: "der", type: "pkcs8" }).toString("base64");
const pubBase64 = publicKey.export({ format: "der", type: "spki" }).toString("base64");

const samplePayload: OfferSignaturePayload = {
  version: SIGNED_PAYLOAD_VERSION,
  code: "OP-2026-000042",
  orgId: "org-123",
  issuerDomain: "nimbusledger.example",
  candidateName: "Riya Verma",
  role: "Software Engineer",
  annualCtc: 950000,
  annualFixed: 850000,
  annualVariable: 100000,
  offerDate: "2026-11-15",
  joiningDate: "2027-06-01",
  expiresOn: "2026-12-15",
};

describe("offer-signature", () => {
  it("signs and verifies a valid offer payload", () => {
    const signature = signOfferPayload(samplePayload, privBase64);
    expect(verifyOfferSignature(samplePayload, signature, pubBase64)).toBe(true);
  });

  it("fails verification when any signed field changes", () => {
    const signature = signOfferPayload(samplePayload, privBase64);
    expect(
      verifyOfferSignature({ ...samplePayload, annualCtc: 950001 }, signature, pubBase64),
    ).toBe(false);
    expect(
      verifyOfferSignature({ ...samplePayload, role: "Senior Engineer" }, signature, pubBase64),
    ).toBe(false);
    expect(
      verifyOfferSignature({ ...samplePayload, candidateName: "Aman Khanna" }, signature, pubBase64),
    ).toBe(false);
  });

  it("computes deterministic fingerprints normalized for case and whitespace", () => {
    const a = computeOfferFingerprint({
      candidateName: "  Riya   Verma ",
      issuerDomain: "NimbusLedger.Example",
      role: "Software Engineer",
      annualCtc: 950000,
      offerDate: "2026-11-15",
    });
    const b = computeOfferFingerprint({
      candidateName: "riya verma",
      issuerDomain: "nimbusledger.example",
      role: "software  engineer",
      annualCtc: 950000,
      offerDate: "2026-11-15",
    });
    expect(a).toBe(b);
  });
});
