import { MAX_UPLOAD_BYTES } from "@/lib/constants";

type AllowedMime = "application/pdf" | "image/png" | "image/jpeg" | "image/webp";

export type FileValidationResult =
  | { ok: true; mime: AllowedMime; sizeBytes: number }
  | { ok: false; message: string };

const MAGIC_SIGNATURES: ReadonlyArray<{ mime: AllowedMime; bytes: readonly number[] }> = [
  { mime: "application/pdf", bytes: [0x25, 0x50, 0x44, 0x46, 0x2d] },
  { mime: "image/png", bytes: [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a] },
  { mime: "image/jpeg", bytes: [0xff, 0xd8, 0xff] },
];

function startsWith(buffer: Buffer, bytes: readonly number[]): boolean {
  return buffer.length >= bytes.length && bytes.every((b, i) => buffer[i] === b);
}

function isWebp(buffer: Buffer): boolean {
  return (
    buffer.length >= 12 &&
    buffer.subarray(0, 4).toString("ascii") === "RIFF" &&
    buffer.subarray(8, 12).toString("ascii") === "WEBP"
  );
}

function detectMime(buffer: Buffer): AllowedMime | null {
  const known = MAGIC_SIGNATURES.find((sig) => startsWith(buffer, sig.bytes));
  if (known) return known.mime;
  return isWebp(buffer) ? "image/webp" : null;
}

/** Validates uploaded file size and magic bytes (PDF, PNG, JPEG, or WebP only). */
export function validateUploadedFile(buffer: Buffer): FileValidationResult {
  if (buffer.length === 0) {
    return { ok: false, message: "The uploaded file is empty." };
  }
  if (buffer.length > MAX_UPLOAD_BYTES) {
    return { ok: false, message: "File is too large. Upload a PDF, PNG, JPEG, or WebP under 2 MB." };
  }

  const mime = detectMime(buffer);
  if (mime) {
    return { ok: true, mime, sizeBytes: buffer.length };
  }

  return {
    ok: false,
    message: "We couldn't read this file. Upload a PDF, PNG, JPEG, or WebP under 2 MB.",
  };
}
