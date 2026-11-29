import { describe, expect, it } from "vitest";
import { nameMatchesEmail } from "./name-matches-email";

describe("nameMatchesEmail", () => {
  it("matches when a 3+ letter name token appears in the email local part", () => {
    expect(nameMatchesEmail("Riya Verma", "riya.verma@inbox.example")).toBe(true);
    expect(nameMatchesEmail("Kabir Sethi", "sethi.k99@gmail.com")).toBe(true);
  });

  it("matches when initials appear in the email local part", () => {
    expect(nameMatchesEmail("Riya Verma", "rv2026@gmail.com")).toBe(true);
    expect(nameMatchesEmail("Riya Verma", "rverma@gmail.com")).toBe(true);
  });

  it("flags mismatch when neither tokens nor initials match", () => {
    expect(nameMatchesEmail("Riya Verma", "arjun.menon@inbox.example")).toBe(false);
    expect(nameMatchesEmail("Neha Iyer", "coolcoder99@gmail.com")).toBe(false);
  });
});
