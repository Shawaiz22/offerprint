import { describe, expect, it } from "vitest";
import { classifyEmailDomain, extractRegistrableDomain, isCollegeDomain } from "./classify-email-domain";

describe("extractRegistrableDomain edge cases", () => {
  it("returns null for empty, whitespace, or spaced input", () => {
    expect(extractRegistrableDomain("")).toBeNull();
    expect(extractRegistrableDomain("   ")).toBeNull();
    expect(extractRegistrableDomain("a b.com")).toBeNull();
    expect(extractRegistrableDomain("user@")).toBeNull();
  });
  it("lowercases and uses the last @ segment", () => {
    expect(extractRegistrableDomain("HR@Mail.Nimbus.Example.COM")).toBe("example.com");
    expect(extractRegistrableDomain("a@b@careers.acme.co.in")).toBe("acme.co.in");
  });
  it("returns null for a bare public suffix or non-domain", () => {
    expect(extractRegistrableDomain("com")).toBeNull();
    expect(extractRegistrableDomain("localhost")).toBeNull();
  });
});

describe("classifyEmailDomain edge cases", () => {
  it("reports invalid with a null registrable domain", () => {
    expect(classifyEmailDomain("???")).toEqual({ kind: "invalid", registrableDomain: null });
  });
  it("prefers disposable over other kinds and reports typo suggestions", () => {
    expect(classifyEmailDomain("x@mailinator.com").kind).toBe("disposable");
    expect(classifyEmailDomain("x@hotmial.com")).toEqual({ kind: "typo", registrableDomain: "hotmial.com", suggestion: "hotmail.com" });
  });
  it("classifies gmail as free and unknown corporate domains as work", () => {
    expect(classifyEmailDomain("x@gmail.com").kind).toBe("free");
    expect(classifyEmailDomain("x@nimbusledger.example").kind).toBe("work");
  });
});

describe("isCollegeDomain edge cases", () => {
  it("accepts every educational suffix, case and space insensitively", () => {
    for (const d of ["iitb.ac.in", "x.edu.in", "mit.edu", "iisc.ernet.in", "tifr.res.in", " IITB.AC.IN "]) {
      expect(isCollegeDomain(d)).toBe(true);
    }
  });
  it("rejects look-alikes", () => {
    expect(isCollegeDomain("ac.in.example.com")).toBe(false);
    expect(isCollegeDomain("education.com")).toBe(false);
  });
});
