"use server";

import { and, eq, isNull } from "drizzle-orm";
import { headers } from "next/headers";
import { z } from "zod";
import type { ActionResult } from "@/server/auth/guards";
import { getDb } from "@/server/db";
import { offer } from "@/server/db/schema";
import { checkRateLimit } from "@/server/rate-limit";

const ctcMatchSchema = z
  .object({
    verifyToken: z.string().trim().min(10).max(64),
    annualCtc: z.coerce.number().int().positive().max(1_000_000_000),
  })
  .strict();

async function getClientIp(): Promise<string> {
  const h = await headers();
  return h.get("x-forwarded-for")?.split(",")[0]?.trim() || h.get("x-real-ip") || "unknown";
}

/** Checks whether an entered annual CTC matches the offer's recorded CTC (Match or No match only). */
export async function checkCtcMatchAction(
  _prev: ActionResult<{ result: "Match" | "No match" }> | null,
  formData: FormData,
): Promise<ActionResult<{ result: "Match" | "No match" }>> {
  const parsed = ctcMatchSchema.safeParse({
    verifyToken: formData.get("verifyToken"),
    annualCtc: formData.get("annualCtc"),
  });
  if (!parsed.success) {
    return {
      ok: false,
      error: {
        code: "VALIDATION_ERROR",
        message: "Enter a whole-rupee annual CTC amount (for example 950000).",
      },
    };
  }

  const ip = await getClientIp();
  const [ipRl, tokenRl] = await Promise.all([
    checkRateLimit("ctcCheck", `ip:${ip}`),
    checkRateLimit("ctcCheck", `tok:${parsed.data.verifyToken}`),
  ]);

  if (!ipRl.allowed || !tokenRl.allowed) {
    return {
      ok: false,
      error: {
        code: "RATE_LIMITED",
        message: "Too many CTC checks. Wait 10 minutes before trying again.",
      },
    };
  }

  const db = getDb();
  const [row] = await db
    .select({ annualCtc: offer.annualCtc, verificationStatus: offer.verificationStatus })
    .from(offer)
    .where(and(eq(offer.verifyToken, parsed.data.verifyToken), isNull(offer.deletedAt)))
    .limit(1);

  if (!row) {
    return { ok: true, data: { result: "No match" } };
  }

  const isMatch = row.annualCtc === parsed.data.annualCtc;
  return { ok: true, data: { result: isMatch ? "Match" : "No match" } };
}
