import { describe, expect, it } from "vitest";
import { buildPrintPaths } from "./build-print-paths";

describe("buildPrintPaths", () => {
  it("draws the exact same print for the same hash", () => {
    const a = buildPrintPaths("abc123signaturehash");
    const b = buildPrintPaths("abc123signaturehash");
    expect(a).toEqual(b);
    expect(a.length).toBeGreaterThanOrEqual(11);
  });

  it("draws different prints for different hashes", () => {
    const a = buildPrintPaths("offer-hash-one");
    const b = buildPrintPaths("offer-hash-two");
    expect(a).not.toEqual(b);
  });

  it("widens gaps in rejected mode", () => {
    const normal = buildPrintPaths("same-seed", { rejected: false });
    const rejected = buildPrintPaths("same-seed", { rejected: true });
    expect(normal).not.toEqual(rejected);
  });
});
