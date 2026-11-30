import "server-only";
import { sql } from "drizzle-orm";
import type { AppDb } from "@/server/db";

/** Takes the next number from the offer code sequence and formats it as OP-<year>-<6 digits>. */
export async function allocateOfferCode(tx: Pick<AppDb, "execute">): Promise<string> {
  const seqResult = await tx.execute(sql`SELECT nextval('offer_code_seq')::bigint AS n`);
  const seqNum = Number((seqResult.rows[0] as { n: string | number } | undefined)?.n ?? 1);
  return `OP-${new Date().getUTCFullYear()}-${String(seqNum).padStart(6, "0")}`;
}
