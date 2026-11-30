import { generateKeyPairSync, randomBytes } from "node:crypto";
import { describe, expect, it } from "vitest";
import { canonicalJson, computeAuditHash, GENESIS_PREV_HASH, verifyAuditChain, type AuditEntryInput, type AuditEntryRecord } from "./audit-chain";
import { decryptDocument, encryptDocument } from "./document-encryption";
import { computeOfferFingerprint, normalizeName, signOfferPayload, verifyOfferSignature, type OfferSignaturePayload } from "./offer-signature";

const entry = (seq: number, over: Partial<AuditEntryInput> = {}): AuditEntryInput => ({
  seq,
  at: new Date(Date.UTC(2026, 10, 29, 10, 0, seq)),
  actorUserId: null,
  actorRole: "system",
  action: "a",
  entityType: "offer",
  entityId: "o1",
  payload: { n: seq },
  ...over,
});
const link = (prev: string, input: AuditEntryInput): AuditEntryRecord => ({ ...input, prevHash: prev, hash: computeAuditHash(prev, input) });

describe("audit chain edge cases", () => {
  it("canonicalJson sorts nested keys, drops undefined, serializes dates and keeps array order", () => {
    expect(canonicalJson({ b: 1, a: { d: undefined, c: [3, { z: 1, y: new Date("2026-01-01T00:00:00Z") }] } })).toBe(
      '{"a":{"c":[3,{"y":"2026-01-01T00:00:00.000Z","z":1}]},"b":1}',
    );
    expect(canonicalJson(null)).toBe("null");
    expect(canonicalJson("x")).toBe('"x"');
  });
  it("hashes the same for a Date and its ISO string, and throws on an invalid timestamp", () => {
    const d = new Date("2026-11-29T10:00:00Z");
    expect(computeAuditHash(GENESIS_PREV_HASH, entry(1, { at: d }))).toBe(computeAuditHash(GENESIS_PREV_HASH, entry(1, { at: d.toISOString() })));
    expect(() => computeAuditHash(GENESIS_PREV_HASH, entry(1, { at: "not a date" }))).toThrow(/Invalid audit timestamp/);
  });
  it("verifies an empty chain and reports the last hash", () => {
    expect(verifyAuditChain([])).toEqual({ ok: true, checkedCount: 0, lastHash: GENESIS_PREV_HASH });
  });
  it("detects a sequence gap", () => {
    const e1 = link(GENESIS_PREV_HASH, entry(1));
    const e3 = link(e1.hash, entry(3));
    expect(verifyAuditChain([e1, e3])).toMatchObject({ ok: false, brokenSeq: 3, reason: expect.stringContaining("sequence jump") });
  });
  it("detects a wrong prev hash, a tampered payload and a wrong start hash", () => {
    const e1 = link(GENESIS_PREV_HASH, entry(1));
    const e2 = link("f".repeat(64), entry(2));
    expect(verifyAuditChain([e1, e2])).toMatchObject({ ok: false, brokenSeq: 2, reason: "prev_hash does not match preceding entry hash" });
    expect(verifyAuditChain([{ ...e1, payload: { n: 99 } }])).toMatchObject({ ok: false, brokenSeq: 1, reason: "hash mismatch" });
    expect(verifyAuditChain([e1], "a".repeat(64))).toMatchObject({ ok: false, brokenSeq: 1 });
  });
  it("verifies a slice that starts from a later prev hash", () => {
    const e1 = link(GENESIS_PREV_HASH, entry(1));
    const e2 = link(e1.hash, entry(2));
    expect(verifyAuditChain([e2], e1.hash)).toEqual({ ok: true, checkedCount: 1, lastHash: e2.hash });
  });
});

describe("document encryption edge cases", () => {
  const key = randomBytes(32).toString("base64");
  it("rejects keys of the wrong length for both directions", () => {
    const short = randomBytes(16).toString("base64");
    expect(() => encryptDocument(Buffer.from("x"), short)).toThrow(/key length/);
    const enc = encryptDocument(Buffer.from("x"), key);
    expect(() => decryptDocument(enc, short)).toThrow(/key length/);
  });
  it("rejects a bad IV or auth tag length", () => {
    const enc = encryptDocument(Buffer.from("secret"), key);
    expect(() => decryptDocument({ ...enc, iv: Buffer.alloc(8) }, key)).toThrow(/IV length/);
    expect(() => decryptDocument({ ...enc, authTag: Buffer.alloc(8) }, key)).toThrow(/auth tag length/);
  });
  it("detects tampered ciphertext and produces a fresh IV each time", () => {
    const enc = encryptDocument(Buffer.from("secret"), key);
    const tampered = Buffer.from(enc.ciphertext);
    tampered[0] ^= 1;
    expect(() => decryptDocument({ ...enc, ciphertext: tampered }, key)).toThrow();
    expect(encryptDocument(Buffer.from("secret"), key).iv.equals(enc.iv)).toBe(false);
  });
  it("round-trips an empty buffer", () => {
    const enc = encryptDocument(Buffer.alloc(0), key);
    expect(decryptDocument(enc, key).length).toBe(0);
  });
});

describe("offer signature edge cases", () => {
  const { privateKey, publicKey } = generateKeyPairSync("ed25519");
  const priv = privateKey.export({ format: "der", type: "pkcs8" }).toString("base64");
  const pub = publicKey.export({ format: "der", type: "spki" }).toString("base64");
  const payload: OfferSignaturePayload = {
    version: 1, code: "OP-1", orgId: "org", issuerDomain: "Nimbus.Example ", candidateName: " Riya Verma ", role: " SWE ",
    annualCtc: 1, annualFixed: 1, annualVariable: null, offerDate: "2026-11-15", joiningDate: null, expiresOn: null,
  };
  it("verifies a signature, tolerating whitespace and domain case differences", () => {
    const sig = signOfferPayload(payload, priv);
    expect(verifyOfferSignature({ ...payload, issuerDomain: "nimbus.example", candidateName: "Riya Verma", role: "SWE" }, sig, pub)).toBe(true);
  });
  it("fails for any changed field, a malformed signature, or a garbage public key", () => {
    const sig = signOfferPayload(payload, priv);
    expect(verifyOfferSignature({ ...payload, annualCtc: 2 }, sig, pub)).toBe(false);
    expect(verifyOfferSignature({ ...payload, expiresOn: "2027-01-01" }, sig, pub)).toBe(false);
    expect(verifyOfferSignature(payload, "AAAA", pub)).toBe(false);
    expect(verifyOfferSignature(payload, sig, "garbage")).toBe(false);
    const other = generateKeyPairSync("ed25519").publicKey.export({ format: "der", type: "spki" }).toString("base64");
    expect(verifyOfferSignature(payload, sig, other)).toBe(false);
  });
  it("fingerprints equal for case and spacing variants and differs on amount or date", () => {
    const base = { candidateName: "Riya Verma", issuerDomain: "nimbus.example", role: "Software Engineer", annualCtc: 1, offerDate: "2026-11-15" };
    const f = computeOfferFingerprint(base);
    expect(f).toMatch(/^[0-9a-f]{64}$/);
    expect(computeOfferFingerprint({ ...base, candidateName: " riya   VERMA ", issuerDomain: "NIMBUS.example ", role: "software  engineer" })).toBe(f);
    expect(computeOfferFingerprint({ ...base, annualCtc: 2 })).not.toBe(f);
    expect(computeOfferFingerprint({ ...base, offerDate: "2026-11-16" })).not.toBe(f);
  });
  it("normalizes names", () => {
    expect(normalizeName("  A   B\tC ")).toBe("a b c");
  });
});
