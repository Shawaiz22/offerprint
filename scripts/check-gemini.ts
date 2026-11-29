/**
 * One-time check that the Gemini key and model IDs work before the build starts.
 * Run: npx tsx --env-file=.env.local scripts/check-gemini.ts
 */
import { GoogleGenAI, Type } from "@google/genai";

const apiKey = process.env.GEMINI_API_KEY;
const models = [process.env.GEMINI_MODEL, process.env.GEMINI_FALLBACK_MODEL].filter(
  (model): model is string => Boolean(model),
);

if (!apiKey) {
  console.error("GEMINI_API_KEY is missing in .env.local");
  process.exit(1);
}
if (models.length === 0) {
  console.error("Set GEMINI_MODEL (and ideally GEMINI_FALLBACK_MODEL) in .env.local");
  process.exit(1);
}

const ai = new GoogleGenAI({ apiKey });

async function checkModel(model: string): Promise<boolean> {
  const startedAt = Date.now();
  try {
    const plain = await ai.models.generateContent({
      model,
      contents: "Reply with the single word OK.",
    });

    const structured = await ai.models.generateContent({
      model,
      contents: "Return status ok and the sum of 2 and 2.",
      config: {
        responseMimeType: "application/json",
        responseSchema: {
          type: Type.OBJECT,
          properties: {
            status: { type: Type.STRING },
            sum: { type: Type.INTEGER },
          },
          required: ["status", "sum"],
        },
      },
    });

    const parsed: unknown = JSON.parse(structured.text ?? "");
    const sumIsFour =
      typeof parsed === "object" && parsed !== null && "sum" in parsed && parsed.sum === 4;

    console.log(
      `PASS ${model}: plain="${(plain.text ?? "").trim()}", json sum ok=${sumIsFour}, ${Date.now() - startedAt} ms`,
    );
    return sumIsFour;
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    console.error(`FAIL ${model}: ${message}`);
    return false;
  }
}

async function listFlashModels(): Promise<void> {
  try {
    const names: string[] = [];
    const pager = await ai.models.list();
    for await (const model of pager) {
      if (model.name?.includes("flash")) names.push(model.name.replace("models/", ""));
    }
    console.log(`Flash models this key can use: ${names.join(", ") || "none found"}`);
  } catch {
    console.log("Could not list models. Check the model IDs in Google AI Studio.");
  }
}

async function main(): Promise<void> {
  const results = await Promise.all(models.map(checkModel));
  if (results.every(Boolean)) {
    console.log("All configured models work. Keep these IDs for the whole build.");
    return;
  }
  await listFlashModels();
  process.exit(1);
}

void main();
