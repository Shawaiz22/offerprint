import { describe, expect, it } from "vitest";
import { computeCompensationRange, filterKAnonymousGroups } from "./k-anonymity";

describe("filterKAnonymousGroups", () => {
  it("hides groups below the default minimum and keeps those at it", () => {
    const groups = [{ role: "a", count: 2 }, { role: "b", count: 3 }, { role: "c", count: 10 }];
    expect(filterKAnonymousGroups(groups).map((g) => g.role)).toEqual(["b", "c"]);
  });
  it("honours a custom minimum and handles an empty list", () => {
    expect(filterKAnonymousGroups([{ count: 4 }, { count: 5 }], 5)).toEqual([{ count: 5 }]);
    expect(filterKAnonymousGroups([])).toEqual([]);
  });
});

describe("computeCompensationRange", () => {
  it("returns null below the k-anonymity minimum", () => {
    expect(computeCompensationRange([])).toBeNull();
    expect(computeCompensationRange([1, 2])).toBeNull();
  });
  it("computes the odd-count median without mutating the input", () => {
    const input = [900, 100, 500];
    expect(computeCompensationRange(input)).toEqual({ min: 100, median: 500, max: 900, count: 3 });
    expect(input).toEqual([900, 100, 500]);
  });
  it("rounds the even-count median to a whole rupee", () => {
    expect(computeCompensationRange([1, 2, 4, 6])).toEqual({ min: 1, median: 3, max: 6, count: 4 });
    expect(computeCompensationRange([1, 2, 3, 4])).toEqual({ min: 1, median: 3, max: 4, count: 4 });
  });
});
