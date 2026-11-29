import { Type } from "@google/genai";
import { describe, expect, it, vi } from "vitest";
import { callGeminiStructuredWithRetry } from "./client";
import { explanationOutputSchema } from "./schemas";

describe("callGeminiStructuredWithRetry", () => {
  it("retries once on fallback model after 503 and returns parsed output", async () => {
    const generateContent = vi
      .fn()
      .mockRejectedValueOnce(new Error("503 UNAVAILABLE"))
      .mockResolvedValueOnce({
        text: JSON.stringify({
          headline: "Offer needs review",
          explanation: "Waiting for the company to confirm.",
          nextSteps: ["Wait for HR confirmation."],
        }),
      });

    const res = await callGeminiStructuredWithRetry({
      ai: { models: { generateContent } as never },
      primaryModel: "primary-model",
      fallbackModel: "fallback-model",
      contents: "test",
      systemInstruction: "test",
      responseSchema: { type: Type.OBJECT },
      zodSchema: explanationOutputSchema,
    });

    expect(generateContent).toHaveBeenCalledTimes(2);
    expect(res.ok).toBe(true);
  });

  it("returns typed AI_UNAVAILABLE error if both primary and fallback fail", async () => {
    const generateContent = vi.fn().mockRejectedValue(new Error("429 RESOURCE_EXHAUSTED"));

    const res = await callGeminiStructuredWithRetry({
      ai: { models: { generateContent } as never },
      primaryModel: "primary-model",
      fallbackModel: "fallback-model",
      contents: "test",
      systemInstruction: "test",
      responseSchema: { type: Type.OBJECT },
      zodSchema: explanationOutputSchema,
    });

    expect(res.ok).toBe(false);
    if (!res.ok) {
      expect(res.error.code).toBe("AI_UNAVAILABLE");
    }
  });
});
