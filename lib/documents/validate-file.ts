import { MAX_UPLOAD_BYTES } from "@/lib/constants";

export type AllowedMime = "application/pdf" | "image/png" | "image/jpeg" | "image/webp";

export type FileValidationResult =
  | { ok: true; mime: AllowedMime; sizeBytes: number }
  | { ok: false; message: string };

/** Validates uploaded file size and magic bytes (PDF, PNG, JPEG, or WebP only). */
export function validateUploadedFile(buffer: Buffer): FileValidationResult {
  if (buffer.length === 0) {
    return { ok: false, message: "The uploaded file is empty." };
  }
  if (buffer.length > MAX_UPLOAD_BYTES) {
    return { ok: false, message: "File is too large. Upload a PDF, PNG, JPEG, or WebP under 2 MB." };
  }

  // PDF: %PDF-
  if (
    buffer.length >= 5 &&
    buffer[0] === 0x25 &&
    buffer[1] === 0x50 &&
    buffer[2] === 0x44 &&
    buffer[3] === 0x46 &&
    buffer[4] === 0x2d
  ) {
    return { ok: true, mime: "application/pdf", sizeBytes: buffer.length };
  }

  // PNG: 89 50 4E 47 0D 0A 1A 0A
  if (
    buffer.length >= 8 &&
    buffer[0] === 0x89 &&
    buffer[1] === 0x50 &&
    buffer[2] === 0x4e &&
    buffer[3] === 0x47 &&
    buffer[4] === 0x0d &&
    buffer[5] === 0x0a &&
    buffer[6] === 0x1a &&
    buffer[7] === 0x0a
  ) {
    return { ok: true, mime: "image/png", sizeBytes: buffer.length };
  }

  // JPEG: FF D8 FF
  if (buffer.length >= 3 && buffer[0] === 0xff && buffer[1] === 0xd8 && buffer[2] === 0xff) {
    return { ok: true, mime: "image/jpeg", sizeBytes: buffer.length };
  }

  // WebP: RIFF....WEBP
  if (
    buffer.length >= 12 &&
    buffer.subarray(0, 4).toString("ascii") === "RIFF" &&
    buffer.subarray(8, 12).toString("ascii") === "WEBP"
  ) {
    return { ok: true, mime: "image/webp", sizeBytes: buffer.length };
  }

  return {
    ok: false,
    message: "We couldn't read this file. Upload a PDF, PNG, JPEG, or WebP under 2 MB.",
  };
}
