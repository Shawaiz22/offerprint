import { describe, expect, it } from "vitest";
import { hashPhone } from "./phone-hash";

describe("hashPhone", () => {
  it("returns a 64-char hex HMAC", () => {
    expect(hashPhone("+91 98765 43210", "pepper")).toMatch(/^[0-9a-f]{64}$/);
  });
  it("ignores spaces, dashes, dots and brackets so formats match", () => {
    const a = hashPhone("+91 (98765) 43210", "pepper");
    expect(hashPhone("+919876543210", "pepper")).toBe(a);
    expect(hashPhone("+91-98765-43210", "pepper")).toBe(a);
    expect(hashPhone("  +91.98765.43210 ", "pepper")).toBe(a);
  });
  it("differs by number and by pepper", () => {
    expect(hashPhone("+919876543210", "pepper")).not.toBe(hashPhone("+919876543211", "pepper"));
    expect(hashPhone("+919876543210", "pepper")).not.toBe(hashPhone("+919876543210", "other"));
  });
  it("refuses an empty pepper", () => {
    expect(() => hashPhone("+919876543210", "")).toThrow(/PHONE_HASH_PEPPER/);
  });
});
