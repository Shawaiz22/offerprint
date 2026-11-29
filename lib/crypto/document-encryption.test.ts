import { randomBytes } from "node:crypto";
import { describe, expect, it } from "vitest";
import { decryptDocument, encryptDocument } from "./document-encryption";

const validKey = randomBytes(32).toString("base64");
const wrongKey = randomBytes(32).toString("base64");

describe("document-encryption", () => {
  it("encrypts and decrypts a document round-trip with matching sha256", () => {
    const plaintext = Buffer.from("%PDF-1.4\nOfferprint test document", "utf8");
    const encrypted = encryptDocument(plaintext, validKey);

    expect(encrypted.ciphertext.equals(plaintext)).toBe(false);
    expect(encrypted.iv).toHaveLength(12);
    expect(encrypted.authTag).toHaveLength(16);
    expect(encrypted.sha256).toMatch(/^[0-9a-f]{64}$/);

    const decrypted = decryptDocument(encrypted, validKey);
    expect(decrypted.equals(plaintext)).toBe(true);
  });

  it("uses a fresh random IV on every encryption", () => {
    const plaintext = Buffer.from("same content", "utf8");
    const first = encryptDocument(plaintext, validKey);
    const second = encryptDocument(plaintext, validKey);

    expect(first.iv.equals(second.iv)).toBe(false);
    expect(first.ciphertext.equals(second.ciphertext)).toBe(false);
    expect(first.sha256).toBe(second.sha256);
  });

  it("rejects decryption with the wrong key", () => {
    const encrypted = encryptDocument(Buffer.from("secret offer"), validKey);
    expect(() => decryptDocument(encrypted, wrongKey)).toThrow();
  });

  it("rejects tampered ciphertext", () => {
    const encrypted = encryptDocument(Buffer.from("secret offer"), validKey);
    const tampered = Buffer.from(encrypted.ciphertext);
    tampered[0] = tampered[0] ^ 0xff;

    expect(() =>
      decryptDocument({ ...encrypted, ciphertext: tampered }, validKey),
    ).toThrow();
  });

  it("rejects keys that are not 32 bytes", () => {
    const shortKey = randomBytes(16).toString("base64");
    expect(() => encryptDocument(Buffer.from("hello"), shortKey)).toThrow(/32 bytes/);
  });
});
