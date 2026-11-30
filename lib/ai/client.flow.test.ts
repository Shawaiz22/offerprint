import { Type } from "@google/genai";
import { beforeEach, describe, expect, it, vi } from "vitest";

const generateContent = vi.fn();
const limit = vi.fn();
const onConflictDoNothing = vi.fn();
const values = vi.fn(() => ({ onConflictDoNothing }));
const env = { GEMINI_API_KEY: "key", GEMINI_MODEL: "primary", GEMINI_FALLBACK_MODEL: "fallback" };

vi.mock("@google/genai", async (importOriginal) => {
  const actual = await importOriginal<Record<string, unknown>>();
  return {
    ...actual,
    GoogleGenAI: class {
      models = { generateContent };
    },
  };
});
vi.mock("@/lib/env", () => ({ getEnv: () => env }));
vi.mock("@/server/db", () => ({
  getDb: () => ({
    select: () => ({ from: () => ({ where: () => ({ limit }) }) }),
    insert: () => ({ values }),
  }),
}));

import {
  callGeminiStructuredWithRetry,
  explainChecksWithAi,
  extractOfferLetterWithAi,
} from "./client";
import { explanationOutputSchema } from "./schemas";

const explanation = { headline: "Needs review", explanation: "Waiting.", nextSteps: ["Wait."] };
const extraction = {
  issuerName: null, issuerEmail: null, issuerWebsite: null, offerCode: null, candidateName: "Riya",
  candidateEmail: null, role: null, location: null, annualCtc: null, annualFixed: null,
  annualVariable: null, offerDate: null, joiningDate: null, expiryDate: null, signatoryName: null,
  signatoryTitle: null, redFlags: [], notes: [], documentText: "text",
};
const explainInput = { verificationStatus: "Pending Verification", checks: [], fieldResults: {} };

beforeEach(() => {
  vi.clearAllMocks();
  Object.assign(env, { GEMINI_API_KEY: "key", GEMINI_MODEL: "primary", GEMINI_FALLBACK_MODEL: "fallback" });
  limit.mockResolvedValue([]);
  onConflictDoNothing.mockResolvedValue(undefined);
});

function call(overrides: Partial<Parameters<typeof callGeminiStructuredWithRetry>[0]> = {}) {
  return callGeminiStructuredWithRetry({
    ai: { models: { generateContent } as never },
    primaryModel: "primary",
    fallbackModel: "fallback",
    contents: "hi",
    systemInstruction: "sys",
    responseSchema: { type: Type.OBJECT },
    zodSchema: explanationOutputSchema,
    ...overrides,
  });
}

describe("callGeminiStructuredWithRetry", () => {
  it("returns parsed data and sends the schema, system instruction and primary model", async () => {
    generateContent.mockResolvedValueOnce({ text: JSON.stringify(explanation) });
    const res = await call();
    expect(res).toEqual({ ok: true, data: explanation });
    expect(generateContent).toHaveBeenCalledTimes(1);
    expect(generateContent.mock.calls[0][0]).toMatchObject({
      model: "primary",
      config: { systemInstruction: "sys", responseMimeType: "application/json" },
    });
  });

  it("times out a slow call and retries on the fallback model", async () => {
    generateContent
      .mockImplementationOnce(() => new Promise(() => undefined))
      .mockResolvedValueOnce({ text: JSON.stringify(explanation) });
    const res = await call({ timeoutMs: 10 });
    expect(res.ok).toBe(true);
    expect(generateContent.mock.calls[1][0].model).toBe("fallback");
  });

  it("does not retry non-transient errors", async () => {
    generateContent.mockRejectedValue(new Error("400 bad request"));
    const res = await call();
    expect(res.ok).toBe(false);
    expect(generateContent).toHaveBeenCalledTimes(1);
  });

  it("treats non-Error rejections as non-retryable unless they look transient", async () => {
    generateContent.mockRejectedValueOnce("boom");
    expect((await call()).ok).toBe(false);
    expect(generateContent).toHaveBeenCalledTimes(1);
  });

  it("does not retry when the fallback equals the primary or is empty", async () => {
    generateContent.mockRejectedValue(new Error("503"));
    await call({ fallbackModel: "primary" });
    await call({ fallbackModel: "" });
    expect(generateContent).toHaveBeenCalledTimes(2);
  });

  it("returns a generic error with no internals when output is invalid JSON", async () => {
    generateContent.mockResolvedValue({ text: "not json" });
    const res = await call();
    expect(res).toEqual({
      ok: false,
      error: { code: "AI_UNAVAILABLE", message: "Reading the letter failed. Try again in a minute." },
    });
  });

  it("discards output that fails schema validation, including unknown keys", async () => {
    generateContent.mockResolvedValue({ text: JSON.stringify({ ...explanation, verdict: "Verified" }) });
    const res = await call({ zodSchema: explanationOutputSchema.strict() });
    expect(res.ok).toBe(false);
  });

  it("treats an empty response as invalid", async () => {
    generateContent.mockResolvedValue({});
    expect((await call()).ok).toBe(false);
  });

  it("fails when the fallback attempt also fails", async () => {
    generateContent.mockRejectedValue(new Error("timeout"));
    const res = await call();
    expect(res.ok).toBe(false);
    expect(generateContent).toHaveBeenCalledTimes(2);
  });
});

describe("extractOfferLetterWithAi", () => {
  const input = { fileBytes: Buffer.from("%PDF-1.4"), mimeType: "application/pdf", fileSha256: "abc" };

  it("fails without calling Gemini when the key or model is not configured", async () => {
    env.GEMINI_API_KEY = "";
    expect((await extractOfferLetterWithAi(input)).ok).toBe(false);
    env.GEMINI_API_KEY = "key";
    env.GEMINI_MODEL = "";
    expect((await extractOfferLetterWithAi(input)).ok).toBe(false);
    expect(generateContent).not.toHaveBeenCalled();
    expect(limit).not.toHaveBeenCalled();
  });

  it("returns a cached extraction without calling Gemini", async () => {
    limit.mockResolvedValueOnce([{ value: extraction }]);
    const res = await extractOfferLetterWithAi(input);
    expect(res).toEqual({ ok: true, data: extraction });
    expect(generateContent).not.toHaveBeenCalled();
  });

  it("ignores a corrupt cache row, calls Gemini and stores the result", async () => {
    limit.mockResolvedValueOnce([{ value: { nonsense: true } }]);
    generateContent.mockResolvedValueOnce({ text: JSON.stringify(extraction) });
    const res = await extractOfferLetterWithAi(input);
    expect(res).toEqual({ ok: true, data: extraction });
    expect(values).toHaveBeenCalledWith({ key: expect.stringMatching(/^[0-9a-f]{64}$/), value: extraction });
    const sent = generateContent.mock.calls[0][0].contents;
    expect(sent[0].inlineData).toEqual({ mimeType: "application/pdf", data: Buffer.from("%PDF-1.4").toString("base64") });
  });

  it("uses the primary model as fallback when none is configured, so it does not retry", async () => {
    env.GEMINI_FALLBACK_MODEL = "";
    generateContent.mockRejectedValue(new Error("503"));
    const res = await extractOfferLetterWithAi(input);
    expect(res.ok).toBe(false);
    expect(generateContent).toHaveBeenCalledTimes(1);
  });

  it("does not cache a failed call", async () => {
    generateContent.mockRejectedValue(new Error("400"));
    const res = await extractOfferLetterWithAi(input);
    expect(res.ok).toBe(false);
    expect(values).not.toHaveBeenCalled();
  });
});

describe("explainChecksWithAi", () => {
  it("fails with an explanation-specific message when not configured", async () => {
    env.GEMINI_MODEL = "";
    const res = await explainChecksWithAi(explainInput);
    expect(res).toEqual({
      ok: false,
      error: { code: "AI_UNAVAILABLE", message: "Explaining the result failed. Try again in a minute." },
    });
  });

  it("wraps the computed results in a data block and caches the answer", async () => {
    generateContent.mockResolvedValueOnce({ text: JSON.stringify(explanation) });
    const res = await explainChecksWithAi(explainInput);
    expect(res).toEqual({ ok: true, data: explanation });
    expect(generateContent.mock.calls[0][0].contents).toContain("<check_results>");
    expect(values).toHaveBeenCalledTimes(1);
  });

  it("uses a different cache key for different inputs and serves cached output", async () => {
    generateContent.mockResolvedValue({ text: JSON.stringify(explanation) });
    await explainChecksWithAi(explainInput);
    await explainChecksWithAi({ ...explainInput, verificationStatus: "Verified" });
    const keys = values.mock.calls.map((c) => (c as unknown as [{ key: string }])[0].key);
    expect(new Set(keys).size).toBe(2);

    limit.mockResolvedValueOnce([{ value: explanation }]);
    generateContent.mockClear();
    const cached = await explainChecksWithAi(explainInput);
    expect(cached).toEqual({ ok: true, data: explanation });
    expect(generateContent).not.toHaveBeenCalled();
  });
});
