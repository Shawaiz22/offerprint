import "server-only";
import { encryptDocument } from "@/lib/crypto/document-encryption";
import { validateUploadedFile } from "@/lib/documents/validate-file";
import { getEnv } from "@/lib/env";
import { getDb } from "@/server/db";
import { document } from "@/server/db/schema";

export type DocumentKind =
  | "offer_letter"
  | "issued_letter"
  | "authorization"
  | "registration"
  | "change_proof"
  | "evidence"
  | "logo";

/** Validates, encrypts with AES-256-GCM, and stores an uploaded file in Postgres. */
export async function storeEncryptedDocument(params: {
  file: File;
  kind: DocumentKind;
  ownerUserId: string | null;
  orgId: string | null;
}): Promise<
  | { ok: true; documentId: string; sha256: string; mime: string; sizeBytes: number }
  | { ok: false; message: string }
> {
  const arrayBuffer = await params.file.arrayBuffer();
  const buffer = Buffer.from(arrayBuffer);
  const validation = validateUploadedFile(buffer);
  if (!validation.ok) {
    return { ok: false, message: validation.message };
  }

  const env = getEnv();
  const encrypted = encryptDocument(buffer, env.DOCUMENT_ENCRYPTION_KEY);

  const db = getDb();
  const [inserted] = await db
    .insert(document)
    .values({
      ownerUserId: params.ownerUserId,
      orgId: params.orgId,
      kind: params.kind,
      mime: validation.mime,
      sizeBytes: validation.sizeBytes,
      sha256: encrypted.sha256,
      ciphertext: encrypted.ciphertext,
      iv: encrypted.iv,
      authTag: encrypted.authTag,
    })
    .returning({ id: document.id });

  return {
    ok: true,
    documentId: inserted.id,
    sha256: encrypted.sha256,
    mime: validation.mime,
    sizeBytes: validation.sizeBytes,
  };
}
