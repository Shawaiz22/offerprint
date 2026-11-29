import type { KeyFactWithVerification } from "@/lib/ai/case-fact-check";
export type { KeyFactWithVerification };

export type CaseDecision = "dismissed" | "warning" | "suspension" | "blacklist";
export type EvidenceStrength = "proven" | "strong" | "weak";

/** Enforces SPEC 9.2: any sanction requires a written reason and at least one proven or strong piece of evidence. */
export function canDecideCase(params: {
  decision: CaseDecision;
  reason: string;
  evidences: readonly { strength: EvidenceStrength }[];
}): { allowed: true } | { allowed: false; reason: string } {
  if (params.reason.trim().length < 5) {
    return {
      allowed: false,
      reason: "Enter a written reason (at least 5 characters) for this decision.",
    };
  }

  if (params.decision !== "dismissed") {
    const hasStrongOrProven = params.evidences.some(
      (e) => e.strength === "proven" || e.strength === "strong",
    );
    if (!hasStrongOrProven) {
      return {
        allowed: false,
        reason:
          "Weak signals alone never allow a sanction. Attach at least one proven or strong piece of evidence.",
      };
    }
  }

  return { allowed: true };
}
