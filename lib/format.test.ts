import { describe, expect, it } from "vitest";
import { formatInr, formatIstDate, formatLpa } from "./format";

describe("formatInr", () => {
  it("uses Indian digit grouping", () => {
    expect(formatInr(950000)).toBe("Rs 9,50,000");
    expect(formatInr(12345678)).toBe("Rs 1,23,45,678");
  });
  it("handles zero and small values", () => {
    expect(formatInr(0)).toBe("Rs 0");
    expect(formatInr(999)).toBe("Rs 999");
  });
});

describe("formatLpa", () => {
  it("shows lakhs with two decimals", () => {
    expect(formatLpa(950000)).toBe("9.50 LPA");
    expect(formatLpa(1200000)).toBe("12.00 LPA");
    expect(formatLpa(0)).toBe("0.00 LPA");
  });
});

describe("formatIstDate", () => {
  it("shifts a late-UTC timestamp into the next IST day", () => {
    expect(formatIstDate(new Date("2026-11-29T20:00:00Z"))).toBe("30 Nov 2026");
  });
  it("accepts ISO strings", () => {
    expect(formatIstDate("2026-01-05T00:00:00Z")).toBe("05 Jan 2026");
  });
});
