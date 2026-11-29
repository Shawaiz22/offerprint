import { describe, expect, it } from "vitest";
import {
  classifyEmailDomain,
  extractRegistrableDomain,
  isCollegeDomain,
} from "./classify-email-domain";

describe("extractRegistrableDomain", () => {
  it("extracts registrable domain from email, subdomain, and URL", () => {
    expect(extractRegistrableDomain("Riya.Verma@careers.nimbusledger.co.in")).toBe(
      "nimbusledger.co.in",
    );
    expect(extractRegistrableDomain("https://www.kestrelrobotics.com/careers")).toBe(
      "kestrelrobotics.com",
    );
    expect(extractRegistrableDomain("not-a-domain")).toBeNull();
  });
});

describe("classifyEmailDomain", () => {
  it("detects free email providers", () => {
    expect(classifyEmailDomain("riya@gmail.com")).toEqual({
      kind: "free",
      registrableDomain: "gmail.com",
    });
    expect(classifyEmailDomain("kabir@yahoo.co.in")).toEqual({
      kind: "free",
      registrableDomain: "yahoo.co.in",
    });
  });

  it("detects disposable email domains", () => {
    expect(classifyEmailDomain("scammer@mailinator.com")).toEqual({
      kind: "disposable",
      registrableDomain: "mailinator.com",
    });
  });

  it("detects common typo domains with a suggestion", () => {
    expect(classifyEmailDomain("tara@gmial.com")).toEqual({
      kind: "typo",
      registrableDomain: "gmial.com",
      suggestion: "gmail.com",
    });
  });

  it("classifies corporate and college domains as work", () => {
    expect(classifyEmailDomain("hr@acme-corp.in")).toEqual({
      kind: "work",
      registrableDomain: "acme-corp.in",
    });
  });

  it("returns invalid for malformed input", () => {
    expect(classifyEmailDomain("bad-email")).toEqual({
      kind: "invalid",
      registrableDomain: null,
    });
  });
});

describe("isCollegeDomain", () => {
  it("identifies Indian and international college domains", () => {
    expect(isCollegeDomain("iitb.ac.in")).toBe(true);
    expect(isCollegeDomain("nit.edu.in")).toBe(true);
    expect(isCollegeDomain("mit.edu")).toBe(true);
    expect(isCollegeDomain("nimbusledger.com")).toBe(false);
  });
});
