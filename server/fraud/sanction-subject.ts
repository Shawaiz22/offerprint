import "server-only";
import { eq } from "drizzle-orm";
import { getDb } from "@/server/db";
import { user } from "@/server/db/schema";

/** Maps a case target type to the sanction subject type (candidate and staff targets are users). */
export function sanctionSubjectType(targetType: string): "organization" | "domain" | "user" {
  if (targetType === "organization") return "organization";
  if (targetType === "domain") return "domain";
  return "user";
}

/** Looks up the target user's phone hash so a sanction also matches a re-registration with the same number. */
export async function lookupTargetPhoneHash(targetUserId: string | null): Promise<string | null> {
  if (!targetUserId) {
    return null;
  }
  const [u] = await getDb()
    .select({ phoneHash: user.phoneHash })
    .from(user)
    .where(eq(user.id, targetUserId))
    .limit(1);
  return u?.phoneHash ?? null;
}
