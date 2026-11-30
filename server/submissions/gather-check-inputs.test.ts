import { generateKeyPairSync } from "node:crypto";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { SIGNED_PAYLOAD_VERSION, signOfferPayload } from "@/lib/crypto/offer-signature";
import { createFakeDb } from "@/tests/helpers/fake-db";
import { gatherSubmissionLookups, type SubmissionLookupParams } from "./gather-check-inputs";

let fake = createFakeDb();
const keys = generateKeyPairSync("ed25519");
const PRIVATE = keys.privateKey.export({ format: "der", type: "pkcs8" }).toString("base64");
const PUBLIC = keys.publicKey.export({ format: "der", type: "spki" }).toString("base64");

vi.mock("@/server/db", () => ({ getDb: () => fake.db }));
vi.mock("@/lib/env", () => ({ getEnv: () => ({ OFFERPRINT_SIGNING_PUBLIC_KEY: PUBLIC }) }));

const params: SubmissionLookupParams = {
  uploaderUserId: "u1",
  issuerDomain: "nimbusledger.example",
  issuerName: "Nimbus Ledger Pvt Ltd",
  offerCode: null,
  fileSha256: "f".repeat(64),
  fingerprint: "fp",
};

const orgRow = { id: "org-1", displayName: "Nimbus Ledger", primaryDomain: "nimbusledger.example", status: "verified" };

function issuedRow(overrides: Record<string, unknown> = {}) {
  const base = {
    id: "offer-1",
    code: "OP-2026-000001",
    orgId: "org-1",
    issuerDomain: "nimbusledger.example",
    issuerNameAtIssue: "Nimbus Ledger",
    candidateUserId: "u-other",
    candidateEmail: "other@inbox.example",
    candidateName: "Asha Rao",
    role: "SDE",
    annualCtc: 1200000,
    annualFixed: 1000000,
    annualVariable: 200000,
    offerDate: "2026-11-01",
    joiningDate: null,
    expiresOn: null,
    signedPayloadVersion: SIGNED_PAYLOAD_VERSION,
    signature: "",
    ...overrides,
  };
  if (!("signatureOverride" in overrides) && base.signature === "") {
    base.signature = signOfferPayload(
      {
        version: SIGNED_PAYLOAD_VERSION,
        code: "OP-2026-000001",
        orgId: "org-1",
        issuerDomain: "nimbusledger.example",
        candidateName: "Asha Rao",
        role: "SDE",
        annualCtc: 1200000,
        annualFixed: 1000000,
        annualVariable: 200000,
        offerDate: "2026-11-01",
        joiningDate: null,
        expiresOn: null,
      },
      PRIVATE,
    );
  }
  return base;
}

describe("gatherSubmissionLookups", () => {
  beforeEach(() => {
    fake = createFakeDb();
  });

  it("returns empty lookups when nothing matches", async () => {
    const res = await gatherSubmissionLookups({ ...params, issuerName: "Unrelated Co" });
    expect(res).toEqual({
      matchedByCodeOffer: null,
      matchedIssuerOrg: null,
      domainBlocklisted: false,
      nameMatchedOrgDomain: null,
      fileSeenOnOtherAccountOfferIds: [],
      fingerprintSeenOnOtherAccountOfferIds: [],
    });
    // domain lookup, primary domain fallback, verified orgs, blocklist, 2 duplicate lookups, fingerprint
    expect(fake.history).toHaveLength(7);
  });

  it("matches the issuer org through the registered domain table", async () => {
    fake.queue([{ orgId: "org-1" }], [orgRow], [{ displayName: "Nimbus Ledger", primaryDomain: "nimbusledger.example" }]);
    const res = await gatherSubmissionLookups(params);
    expect(res.matchedIssuerOrg).toEqual(orgRow);
    expect(res.nameMatchedOrgDomain).toBe("nimbusledger.example");
  });

  it("falls back to the organization primary domain, and tolerates a dangling domain row", async () => {
    fake.queue([], [orgRow]);
    expect((await gatherSubmissionLookups(params)).matchedIssuerOrg).toEqual(orgRow);

    fake = createFakeDb();
    fake.queue([{ orgId: "gone" }], []);
    expect((await gatherSubmissionLookups(params)).matchedIssuerOrg).toBeNull();
  });

  it("finds a verified org the letter names when the name contains or is contained", async () => {
    fake.queue([], [], [{ displayName: "Nimbus", primaryDomain: "nimbus.example" }]);
    expect((await gatherSubmissionLookups(params)).nameMatchedOrgDomain).toBe("nimbus.example");

    fake = createFakeDb();
    fake.queue([], [], [{ displayName: "NIMBUS LEDGER PVT LTD GROUP", primaryDomain: "group.example" }]);
    expect((await gatherSubmissionLookups(params)).nameMatchedOrgDomain).toBe("group.example");
  });

  it("flags a blocklisted domain and duplicates seen on other accounts", async () => {
    fake.queue([], [], [], [{ id: "sanction-1" }], [{ offerId: "off-a" }], [{ id: "off-b" }], [{ id: "off-c" }]);
    const res = await gatherSubmissionLookups(params);
    expect(res.domainBlocklisted).toBe(true);
    expect(res.fileSeenOnOtherAccountOfferIds).toEqual(["off-a", "off-b"]);
    expect(res.fingerprintSeenOnOtherAccountOfferIds).toEqual(["off-c"]);
  });

  it("verifies the Ed25519 signature of an issued offer found by code", async () => {
    fake.queue([issuedRow()]);
    const res = await gatherSubmissionLookups({ ...params, offerCode: "OP-2026-000001" });
    expect(res.matchedByCodeOffer).toMatchObject({
      id: "offer-1",
      code: "OP-2026-000001",
      candidateUserId: "u-other",
      signatureValid: true,
    });
  });

  it("marks the signature invalid when the stored record was altered, unsigned, or has no org", async () => {
    for (const row of [
      issuedRow({ annualCtc: 9999999 }),
      issuedRow({ signature: "not-a-signature" }),
      issuedRow({ signatureOverride: true, signature: null }),
      issuedRow({ orgId: null }),
    ]) {
      fake = createFakeDb();
      fake.queue([row]);
      const res = await gatherSubmissionLookups({ ...params, offerCode: "OP-2026-000001" });
      expect(res.matchedByCodeOffer?.signatureValid).toBe(false);
    }
  });

  it("treats an unknown code as no match and falls back to payload version 1", async () => {
    fake.queue([]);
    expect((await gatherSubmissionLookups({ ...params, offerCode: "OP-NOPE" })).matchedByCodeOffer).toBeNull();

    fake = createFakeDb();
    fake.queue([issuedRow({ signedPayloadVersion: null, candidateName: null })]);
    const res = await gatherSubmissionLookups({ ...params, offerCode: "OP-2026-000001" });
    expect(res.matchedByCodeOffer?.candidateName).toBeNull();
    expect(res.matchedByCodeOffer?.signatureValid).toBe(false);
  });
});
