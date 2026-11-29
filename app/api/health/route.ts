import { GoogleGenAI } from "@google/genai";
import { Pool } from "@neondatabase/serverless";
import { NextResponse } from "next/server";
import { getEnv } from "@/lib/env";

const AI_HEALTH_CACHE_TTL_MS = 10 * 60 * 1000;

let cachedAiOkUntil = 0;

async function checkDatabase(databaseUrl: string): Promise<"ok" | "error"> {
  if (!databaseUrl) {
    return "error";
  }
  const pool = new Pool({ connectionString: databaseUrl });
  try {
    await pool.query("SELECT 1");
    return "ok";
  } catch {
    return "error";
  } finally {
    await pool.end().catch(() => undefined);
  }
}

async function checkGemini(apiKey: string, model: string): Promise<"ok" | "error"> {
  if (!apiKey || !model) {
    return "error";
  }
  const now = Date.now();
  if (now < cachedAiOkUntil) {
    return "ok";
  }

  try {
    const ai = new GoogleGenAI({ apiKey });
    const result = await Promise.race([
      ai.models.generateContent({
        model,
        contents: "Reply with the single word OK.",
      }),
      new Promise<never>((_, reject) =>
        setTimeout(() => reject(new Error("Health ping timeout")), 10_000),
      ),
    ]);
    if (typeof result.text === "string" && result.text.trim().length > 0) {
      cachedAiOkUntil = now + AI_HEALTH_CACHE_TTL_MS;
      return "ok";
    }
    return "error";
  } catch {
    return "error";
  }
}

/** Reports database and Gemini availability for deployment health checks. */
export async function GET() {
  const env = getEnv();
  const [db, ai] = await Promise.all([
    checkDatabase(env.DATABASE_URL),
    checkGemini(env.GEMINI_API_KEY, env.GEMINI_MODEL),
  ]);

  const healthy = db === "ok" && ai === "ok";
  return NextResponse.json({ db, ai }, { status: healthy ? 200 : 503 });
}
