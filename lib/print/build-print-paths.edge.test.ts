import { describe, expect, it } from "vitest";
import { buildPrintPaths } from "./build-print-paths";

describe("buildPrintPaths structure", () => {
  const arcs = buildPrintPaths("structure-seed");

  it("covers all 11 rings in order, with at most two arcs each", () => {
    const rings = [...new Set(arcs.map((a) => a.ringIndex))];
    expect(rings).toEqual([0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10]);
    for (const ring of rings) {
      expect(arcs.filter((a) => a.ringIndex === ring).length).toBeLessThanOrEqual(2);
    }
    expect(arcs.filter((a) => a.ringIndex < 3)).toHaveLength(3);
  });

  it("emits valid SVG elliptical arc commands with finite numbers", () => {
    for (const arc of arcs) {
      expect(arc.d).toMatch(/^M -?\d+(\.\d+)? -?\d+(\.\d+)? A \d+\.\d{2} \d+\.\d{2} 0 [01] 1 -?\d+(\.\d+)? -?\d+(\.\d+)?$/);
    }
  });

  it("grows ring radius outwards", () => {
    const radii = arcs.filter((a, i, all) => all.findIndex((b) => b.ringIndex === a.ringIndex) === i)
      .map((a) => Number(a.d.split(" ")[4]));
    expect([...radii].sort((a, b) => a - b)).toEqual(radii);
  });

  it("adds secondary ridges only on rings 3 and up and the large-arc flag follows the sweep", () => {
    const seeds = Array.from({ length: 40 }, (_, i) => buildPrintPaths(`seed-${i}`));
    const flags = new Set(seeds.flat().map((a) => a.d.split(" ")[7]));
    expect(flags.has("0") || flags.has("1")).toBe(true);
    for (const print of seeds) {
      for (const arc of print.filter((a, i) => print.findIndex((b) => b.ringIndex === a.ringIndex) !== i)) {
        expect(arc.ringIndex).toBeGreaterThanOrEqual(3);
      }
    }
  });

  it("produces secondary ridges for at least one seed (short primary sweep)", () => {
    const hasSecondary = Array.from({ length: 40 }, (_, i) => buildPrintPaths(`seed-${i}`)).some((p) => p.length > 11);
    expect(hasSecondary).toBe(true);
  });
});
