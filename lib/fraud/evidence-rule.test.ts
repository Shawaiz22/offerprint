import { describe, expect, it } from "vitest";
import { verifyCaseAssistantCitations } from "@/lib/ai/case-fact-check";
import { canDecideCase } from "./evidence-rule";

describe("canDecideCase", () => {
  it("refuses a sanction when only weak evidence exists", () => {
    const res = canDecideCase({
      decision: "suspension",
      reason: "Looks suspicious",
      evidences: [{ strength: "weak" }],
    });
    expect(res.allowed).toBe(false);
  });

  it("allows a sanction when proven or strong evidence and reason are present", () => {
    const res = canDecideCase({
      decision: "blacklist",
      reason: "Confirmed domain mismatch and upfront fee demand.",
      evidences: [{ strength: "weak" }, { strength: "strong" }],
    });
    expect(res.allowed).toBe(true);
  });

  it("allows dismissing a case with a written reason even with weak evidence", () => {
    const res = canDecideCase({
      decision: "dismissed",
      reason: "Candidate clarified the typo.",
      evidences: [{ strength: "weak" }],
    });
    expect(res.allowed).toBe(true);
  });
});

describe("verifyCaseAssistantCitations", () => {
  it("marks facts with unreturned cited IDs as Not confirmed (verified: false)", () => {
    const returnedIds = new Set(["offer-1", "sub-1"]);
    const checked = verifyCaseAssistantCitations(
      [
        { statement: "Offer was issued by Kestrel.", citedIds: ["offer-1"] },
        { statement: "Hallucinated record.", citedIds: ["offer-999"] },
        { statement: "No citations.", citedIds: [] },
      ],
      returnedIds,
    );

    expect(checked[0].verified).toBe(true);
    expect(checked[1].verified).toBe(false);
    expect(checked[2].verified).toBe(false);
  });
});
