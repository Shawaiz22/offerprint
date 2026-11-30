import { beforeEach, describe, expect, it, vi } from "vitest";
import { decryptDocument } from "@/lib/crypto/document-encryption";
import { createFakeDb } from "@/tests/helpers/fake-db";
import { payloadsOf } from "@/tests/helpers/db-payloads";
import { storeEncryptedDocument } from "./store";

let fake = createFakeDb();
const KEY = Buffer.alloc(32, 7).toString("base64");

vi.mock("@/server/db", () => ({ getDb: () => fake.db }));
vi.mock("@/lib/env", () => ({ getEnv: () => ({ DOCUMENT_ENCRYPTION_KEY: KEY }) }));

const PDF_BYTES = Buffer.concat([Buffer.from("%PDF-1.4\n"), Buffer.from("hello letter")]);

function toFile(bytes: Buffer, name = "letter.pdf"): File {
  return new File([new Uint8Array(bytes)], name);
}

describe("storeEncryptedDocument", () => {
  beforeEach(() => {
    fake = createFakeDb();
  });

  it("rejects files whose magic bytes are not an allowed type and writes nothing", async () => {
    const res = await storeEncryptedDocument({
      file: toFile(Buffer.from("MZ not a document")),
      kind: "evidence",
      ownerUserId: "u1",
      orgId: null,
    });
    expect(res.ok).toBe(false);
    expect(fake.history).toHaveLength(0);
  });

  it("encrypts a valid PDF before inserting and returns the new document id", async () => {
    fake.queue([{ id: "doc-1" }]);
    const res = await storeEncryptedDocument({
      file: toFile(PDF_BYTES),
      kind: "offer_letter",
      ownerUserId: "u1",
      orgId: "org-1",
    });

    expect(res).toMatchObject({ ok: true, documentId: "doc-1", mime: "application/pdf", sizeBytes: PDF_BYTES.length });
    const [row] = payloadsOf(fake, "insert") as Array<Record<string, Buffer | string | null>>;
    expect(row.ownerUserId).toBe("u1");
    expect(row.orgId).toBe("org-1");
    expect(row.kind).toBe("offer_letter");
    expect(Buffer.isBuffer(row.ciphertext) && row.ciphertext.equals(PDF_BYTES)).toBe(false);
    const plain = decryptDocument(
      { ciphertext: row.ciphertext as Buffer, iv: row.iv as Buffer, authTag: row.authTag as Buffer },
      KEY,
    );
    expect(plain.equals(PDF_BYTES)).toBe(true);
  });
});
