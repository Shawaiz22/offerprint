import { createCipheriv, createDecipheriv, createHash, randomBytes } from "node:crypto";

const AES_256_KEY_BYTES = 32;
const GCM_IV_BYTES = 12;
const GCM_AUTH_TAG_BYTES = 16;

export interface EncryptedDocument {
  ciphertext: Buffer;
  iv: Buffer;
  authTag: Buffer;
  sha256: string;
}

function decodeKey(keyBase64: string): Buffer {
  const key = Buffer.from(keyBase64, "base64");
  if (key.length !== AES_256_KEY_BYTES) {
    throw new Error(
      `Invalid document encryption key length: expected ${AES_256_KEY_BYTES} bytes, got ${key.length}`,
    );
  }
  return key;
}

/** Encrypts a document buffer with AES-256-GCM and returns ciphertext, IV, auth tag, and plaintext SHA-256. */
export function encryptDocument(plaintext: Buffer, keyBase64: string): EncryptedDocument {
  const key = decodeKey(keyBase64);
  const iv = randomBytes(GCM_IV_BYTES);
  const sha256 = createHash("sha256").update(plaintext).digest("hex");

  const cipher = createCipheriv("aes-256-gcm", key, iv);
  const ciphertext = Buffer.concat([cipher.update(plaintext), cipher.final()]);
  const authTag = cipher.getAuthTag();

  return { ciphertext, iv, authTag, sha256 };
}

/** Decrypts an AES-256-GCM encrypted document buffer and verifies its authentication tag. */
export function decryptDocument(
  encrypted: Pick<EncryptedDocument, "ciphertext" | "iv" | "authTag">,
  keyBase64: string,
): Buffer {
  const key = decodeKey(keyBase64);
  if (encrypted.iv.length !== GCM_IV_BYTES) {
    throw new Error(`Invalid IV length: expected ${GCM_IV_BYTES} bytes`);
  }
  if (encrypted.authTag.length !== GCM_AUTH_TAG_BYTES) {
    throw new Error(`Invalid auth tag length: expected ${GCM_AUTH_TAG_BYTES} bytes`);
  }

  const decipher = createDecipheriv("aes-256-gcm", key, encrypted.iv);
  decipher.setAuthTag(encrypted.authTag);
  return Buffer.concat([decipher.update(encrypted.ciphertext), decipher.final()]);
}
