import "server-only";
import { Pool } from "@neondatabase/serverless";
import { drizzle, type NeonDatabase } from "drizzle-orm/neon-serverless";
import { getEnv } from "@/lib/env";
import * as schema from "./schema";

export type AppDb = NeonDatabase<typeof schema>;

let cachedPool: Pool | null = null;
let cachedDb: AppDb | null = null;

/** Returns the shared Neon serverless Drizzle database instance (supports transactions). */
export function getDb(): AppDb {
  if (cachedDb) {
    return cachedDb;
  }
  const { DATABASE_URL } = getEnv();
  if (!DATABASE_URL) {
    throw new Error("DATABASE_URL is not configured");
  }
  cachedPool = new Pool({ connectionString: DATABASE_URL });
  cachedDb = drizzle(cachedPool, { schema });
  return cachedDb;
}

/** Closes the shared connection pool (for scripts and tests). */
export async function closeDb(): Promise<void> {
  if (cachedPool) {
    await cachedPool.end();
    cachedPool = null;
    cachedDb = null;
  }
}

export { schema };
