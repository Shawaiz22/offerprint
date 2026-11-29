import { describe, expect, it } from "vitest";
import { MAX_UPLOAD_BYTES } from "@/lib/constants";
import { validateUploadedFile } from "./validate-file";

describe("validateUploadedFile", () => {
  it("accepts PDF, PNG, JPEG, and WebP magic bytes", () => {
    expect(validateUploadedFile(Buffer.from("%PDF-1.7\nhello")).ok).toBe(true);
    expect(
      validateUploadedFile(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0x00]))
        .ok,
    ).toBe(true);
    expect(validateUploadedFile(Buffer.from([0xff, 0xd8, 0xff, 0xe0])).ok).toBe(true);
    expect(validateUploadedFile(Buffer.from("RIFF\x00\x00\x00\x00WEBP")).ok).toBe(true);
  });

  it("rejects executable or text files disguised as PDF", () => {
    const res = validateUploadedFile(Buffer.from("MZ\x90\x00fake"));
    expect(res.ok).toBe(false);
  });

  it("rejects files larger than MAX_UPLOAD_BYTES", () => {
    const big = Buffer.alloc(MAX_UPLOAD_BYTES + 1);
    big.write("%PDF-1.7");
    const res = validateUploadedFile(big);
    expect(res.ok).toBe(false);
  });
});
