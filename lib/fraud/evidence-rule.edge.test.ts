import { describe, expect, it } from "vitest";
import { canDecideCase } from "./evidence-rule";

describe("canDecideCase edge cases", () => {
  const strong = [{ strength: "strong" as const }];
  it("requires a trimmed reason of at least 5 characters, even for dismissals", () => {
    expect(canDecideCase({ decision: "dismissed", reason: "  ab  ", evidences: [] })).toMatchObject({ allowed: false, reason: expect.stringContaining("written reason") });
    expect(canDecideCase({ decision: "dismissed", reason: "12345", evidences: [] })).toEqual({ allowed: true });
  });
  it("allows every sanction level with proven or strong evidence", () => {
    for (const decision of ["warning", "suspension", "blacklist"] as const) {
      expect(canDecideCase({ decision, reason: "Clear evidence", evidences: strong })).toEqual({ allowed: true });
      expect(canDecideCase({ decision, reason: "Clear evidence", evidences: [{ strength: "proven" }] })).toEqual({ allowed: true });
    }
  });
  it("refuses every sanction level with no or only weak evidence", () => {
    for (const decision of ["warning", "suspension", "blacklist"] as const) {
      expect(canDecideCase({ decision, reason: "Clear evidence", evidences: [] })).toMatchObject({ allowed: false });
      expect(canDecideCase({ decision, reason: "Clear evidence", evidences: [{ strength: "weak" }, { strength: "weak" }] })).toMatchObject({ allowed: false });
    }
  });
  it("accepts a strong item hidden among weak ones", () => {
    expect(canDecideCase({ decision: "suspension", reason: "Clear evidence", evidences: [{ strength: "weak" }, { strength: "strong" }] })).toEqual({ allowed: true });
  });
});
