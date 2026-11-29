import { K_ANONYMITY_MIN } from "@/lib/constants";

export interface CountableGroup {
  count: number;
}

/** Filters aggregate groups to enforce k-anonymity (hides any group with fewer than 3 offers). */
export function filterKAnonymousGroups<T extends CountableGroup>(
  groups: readonly T[],
  minSize: number = K_ANONYMITY_MIN,
): T[] {
  return groups.filter((g) => g.count >= minSize);
}

/** Computes min, median, and max for a non-empty array of integer CTC values. */
export function computeCompensationRange(values: readonly number[]): {
  min: number;
  median: number;
  max: number;
  count: number;
} | null {
  if (values.length < K_ANONYMITY_MIN) {
    return null;
  }
  const sorted = [...values].sort((a, b) => a - b);
  const mid = Math.floor(sorted.length / 2);
  const median =
    sorted.length % 2 === 0
      ? Math.round((sorted[mid - 1] + sorted[mid]) / 2)
      : sorted[mid];
  return {
    min: sorted[0],
    median,
    max: sorted[sorted.length - 1],
    count: sorted.length,
  };
}
