import { describe, expect, it } from "vitest";
import { generateOtp, isWithinResendCooldown, otpMatches, sha256Hex } from "./otp";

describe("sha256Hex", () => {
  it("matches the known digest of 'abc'", () => {
    expect(sha256Hex("abc")).toBe("ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad");
  });
});

describe("generateOtp", () => {
  it("always returns six digits", () => {
    for (let i = 0; i < 200; i += 1) {
      expect(generateOtp()).toMatch(/^[1-9]\d{5}$/);
    }
  });
});

describe("otpMatches", () => {
  const hash = sha256Hex("123456");

  it("accepts the right code", () => {
    expect(otpMatches("123456", hash)).toBe(true);
  });

  it("rejects a wrong code", () => {
    expect(otpMatches("654321", hash)).toBe(false);
  });

  it("rejects a stored hash of the wrong length without throwing", () => {
    expect(otpMatches("123456", "abcd")).toBe(false);
    expect(otpMatches("123456", "")).toBe(false);
  });
});

describe("isWithinResendCooldown", () => {
  const now = 1_000_000;

  it("is true inside the cooldown and false at or after its end", () => {
    expect(isWithinResendCooldown(JSON.stringify({ lastSentAt: now - 59_000 }), now, 60)).toBe(true);
    expect(isWithinResendCooldown(JSON.stringify({ lastSentAt: now - 60_000 }), now, 60)).toBe(false);
  });

  it("never blocks on unreadable or shapeless payloads", () => {
    for (const raw of ["not json", "null", "42", "{}", JSON.stringify({ lastSentAt: "soon" })]) {
      expect(isWithinResendCooldown(raw, now, 60)).toBe(false);
    }
  });
});
