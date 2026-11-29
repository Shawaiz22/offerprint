import { describe, expect, it } from "vitest";
import { computeCompensationRange, filterKAnonymousGroups } from "./k-anonymity";

describe("k-anonymity", () => {
  it("hides any group with fewer than 3 offers", () => {
    const groups = [
      { role: "Software Engineer", count: 6 },
      { role: "Data Analyst", count: 2 },
      { role: "Designer", count: 1 },
      { role: "Support Associate", count: 3 },
    ];
    const filtered = filterKAnonymousGroups(groups);
    expect(filtered.map((g) => g.role)).toEqual(["Software Engineer", "Support Associate"]);
  });

  it("returns null compensation range when fewer than 3 values exist", () => {
    expect(computeCompensationRange([800000, 900000])).toBeNull();
    expect(computeCompensationRange([800000, 900000, 1000000])).toEqual({
      min: 800000,
      median: 900000,
      max: 1000000,
      count: 3,
    });
  });
});
