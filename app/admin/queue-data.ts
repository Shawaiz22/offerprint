import "server-only";
import { desc, eq, inArray } from "drizzle-orm";
import { getDb } from "@/server/db";
import { fraudCase, organization, orgChangeRequest, orgClaim, user } from "@/server/db/schema";

/** Loads the three admin review queues: org claims, locked-field changes and open fraud cases. */
export async function loadAdminQueues() {
  const db = getDb();
  const [claims, changeRequests, cases] = await Promise.all([
    db
      .select({ claim: orgClaim, org: organization, claimantName: user.name, claimantEmail: user.email })
      .from(orgClaim)
      .innerJoin(organization, eq(orgClaim.orgId, organization.id))
      .innerJoin(user, eq(orgClaim.claimantUserId, user.id))
      .where(inArray(orgClaim.status, ["submitted", "needs_info", "pending"]))
      .orderBy(desc(orgClaim.createdAt)),
    db
      .select({ cr: orgChangeRequest, orgName: organization.displayName })
      .from(orgChangeRequest)
      .innerJoin(organization, eq(orgChangeRequest.orgId, organization.id))
      .where(inArray(orgChangeRequest.status, ["pending", "needs_info"]))
      .orderBy(desc(orgChangeRequest.createdAt)),
    db
      .select()
      .from(fraudCase)
      .where(inArray(fraudCase.status, ["reported", "under_review", "awaiting_response", "appealed"]))
      .orderBy(desc(fraudCase.createdAt))
      .limit(20),
  ]);
  return { claims, changeRequests, cases };
}
