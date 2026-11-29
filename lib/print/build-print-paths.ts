import { createHash } from "node:crypto";

export interface PrintArc {
  d: string;
  ringIndex: number;
}

function polarToCartesian(cx: number, cy: number, rx: number, ry: number, deg: number) {
  const rad = (deg * Math.PI) / 180;
  return {
    x: Number((cx + rx * Math.cos(rad)).toFixed(2)),
    y: Number((cy + ry * Math.sin(rad)).toFixed(2)),
  };
}

function describeEllipticalArc(
  cx: number,
  cy: number,
  rx: number,
  ry: number,
  startDeg: number,
  sweepDeg: number,
): string {
  const start = polarToCartesian(cx, cy, rx, ry, startDeg);
  const end = polarToCartesian(cx, cy, rx, ry, startDeg + sweepDeg);
  const largeArcFlag = sweepDeg > 180 ? 1 : 0;
  return `M ${start.x} ${start.y} A ${rx.toFixed(2)} ${ry.toFixed(2)} 0 ${largeArcFlag} 1 ${end.x} ${end.y}`;
}

/** Generates 11 deterministic concentric elliptical thumbprint arcs from a hash or seed string. */
export function buildPrintPaths(
  hashOrSeed: string,
  options?: { rejected?: boolean },
): PrintArc[] {
  const digest = createHash("sha256").update(hashOrSeed, "utf8").digest();
  const cx = 80;
  const cy = 80;
  const ringCount = 11;
  const arcs: PrintArc[] = [];

  for (let i = 0; i < ringCount; i++) {
    const b1 = digest[i % digest.length] ?? 0;
    const b2 = digest[(i + 11) % digest.length] ?? 0;
    const b3 = digest[(i + 22) % digest.length] ?? 0;

    const rx = 12 + i * 5.6;
    const ry = rx * (1.08 + ((b1 % 12) / 100));
    const startDeg = (b1 * 360) / 256;
    const gapDeg = options?.rejected ? 55 + (b2 % 40) : 24 + (b2 % 35);
    const primarySweep = Math.min(295, Math.max(110, 360 - gapDeg - (b3 % 45)));

    arcs.push({
      d: describeEllipticalArc(cx, cy, rx, ry, startDeg, primarySweep),
      ringIndex: i,
    });

    // Add a secondary shorter ridge segment on outer rings for organic thumbprint texture
    if (i >= 3 && primarySweep < 260) {
      const secondStart = (startDeg + primarySweep + gapDeg * 0.6) % 360;
      const secondSweep = Math.max(25, Math.min(70, 360 - primarySweep - gapDeg));
      arcs.push({
        d: describeEllipticalArc(cx, cy, rx, ry, secondStart, secondSweep),
        ringIndex: i,
      });
    }
  }

  return arcs;
}
