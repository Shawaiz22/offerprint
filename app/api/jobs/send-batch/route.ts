import { Receiver } from "@upstash/qstash";
import { NextResponse } from "next/server";
import { getEnv } from "@/lib/env";
import { processDueBatches } from "@/server/offers/process-batches";

/** Processes delayed offer batch sends when triggered by Upstash QStash. */
export async function POST(request: Request) {
  const env = getEnv();
  const signature = request.headers.get("upstash-signature") ?? "";
  const body = await request.text();

  if (env.QSTASH_CURRENT_SIGNING_KEY && env.QSTASH_NEXT_SIGNING_KEY) {
    const receiver = new Receiver({
      currentSigningKey: env.QSTASH_CURRENT_SIGNING_KEY,
      nextSigningKey: env.QSTASH_NEXT_SIGNING_KEY,
    });
    const valid = await receiver
      .verify({
        signature,
        body,
      })
      .catch(() => false);

    if (!valid) {
      return NextResponse.json({ error: "Invalid QStash signature" }, { status: 401 });
    }
  }

  const result = await processDueBatches();
  return NextResponse.json(result);
}
