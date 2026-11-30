import { describe, expect, it } from "vitest";
import { MAX_UPLOAD_BYTES } from "@/lib/constants";
import { validateUploadedFile } from "./validate-file";

const pad = (head: number[], total = 64) => Buffer.concat([Buffer.from(head), Buffer.alloc(total - head.length)]);

describe("validateUploadedFile edge cases", () => {
  it("rejects an empty file with a specific message", () => {
    expect(validateUploadedFile(Buffer.alloc(0))).toEqual({ ok: false, message: "The uploaded file is empty." });
  });
  it("accepts a file exactly at the size limit and rejects one byte over", () => {
    const atLimit = Buffer.concat([Buffer.from("%PDF-"), Buffer.alloc(MAX_UPLOAD_BYTES - 5)]);
    expect(validateUploadedFile(atLimit)).toMatchObject({ ok: true, mime: "application/pdf", sizeBytes: MAX_UPLOAD_BYTES });
    const over = Buffer.concat([atLimit, Buffer.from([0])]);
    expect(validateUploadedFile(over)).toMatchObject({ ok: false, message: expect.stringContaining("too large") });
  });
  it("detects each type by its signature and reports size", () => {
    expect(validateUploadedFile(pad([0x25, 0x50, 0x44, 0x46, 0x2d]))).toMatchObject({ mime: "application/pdf", sizeBytes: 64 });
    expect(validateUploadedFile(pad([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))).toMatchObject({ mime: "image/png" });
    expect(validateUploadedFile(pad([0xff, 0xd8, 0xff, 0xe0]))).toMatchObject({ mime: "image/jpeg" });
    const webp = Buffer.concat([Buffer.from("RIFF"), Buffer.alloc(4), Buffer.from("WEBP"), Buffer.alloc(8)]);
    expect(validateUploadedFile(webp)).toMatchObject({ mime: "image/webp" });
  });
  it("rejects partial signatures and RIFF files that are not WebP", () => {
    expect(validateUploadedFile(Buffer.from("%PDF"))).toMatchObject({ ok: false });
    expect(validateUploadedFile(pad([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0b]))).toMatchObject({ ok: false });
    expect(validateUploadedFile(Buffer.from([0xff, 0xd8]))).toMatchObject({ ok: false });
    const wav = Buffer.concat([Buffer.from("RIFF"), Buffer.alloc(4), Buffer.from("WAVE"), Buffer.alloc(8)]);
    expect(validateUploadedFile(wav)).toMatchObject({ ok: false });
    expect(validateUploadedFile(Buffer.from("RIFF....WEB"))).toMatchObject({ ok: false });
  });
  it("rejects an executable with a safe, generic message", () => {
    const res = validateUploadedFile(Buffer.from("MZ\x90\x00 not a document at all"));
    expect(res).toEqual({
      ok: false,
      message: "We couldn't read this file. Upload a PDF, PNG, JPEG, or WebP under 2 MB.",
    });
  });
});
