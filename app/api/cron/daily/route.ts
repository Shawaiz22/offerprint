import { timingSafeEqual } from "node:crypto";
import { NextResponse } from "next/server";
import { getEnv } from "@/lib/env";
import { runDailyJobs } from "@/server/cron/daily";

/** Runs daily scheduled jobs when authenticated with CRON_SECRET. */
export async function GET(request: Request) {
  const { CRON_SECRET } = getEnv();
  const authHeader = request.headers.get("authorization") ?? "";
  const expected = `Bearer ${CRON_SECRET}`;

  const a = Buffer.from(authHeader, "utf8");
  const b = Buffer.from(expected, "utf8");
  if (!CRON_SECRET || a.length !== b.length || !timingSafeEqual(a, b)) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const summary = await runDailyJobs();
  return NextResponse.json({ ok: true, ...summary });
}
