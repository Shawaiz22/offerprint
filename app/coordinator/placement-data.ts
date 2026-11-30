import "server-only";
import { and, eq, inArray, isNull, like } from "drizzle-orm";
import { K_ANONYMITY_MIN } from "@/lib/constants";
import { computeCompensationRange, filterKAnonymousGroups } from "@/lib/insights/k-anonymity";
import { getDb } from "@/server/db";
import { offer, user, userEmail } from "@/server/db/schema";

/** Loads students linked to the institution's domain and their offers, without salaries. */
export async function loadPlacementData(primaryDomain: string) {
  const db = getDb();
  const linkedStudents = await db
    .select({ userId: userEmail.userId, studentName: user.name, collegeEmail: userEmail.email })
    .from(userEmail)
    .innerJoin(user, eq(userEmail.userId, user.id))
    .where(and(like(userEmail.email, `%@${primaryDomain}`), isNull(user.deletedAt)));

  const studentIds = [...new Set(linkedStudents.map((s) => s.userId))];
  const studentOffers =
    studentIds.length > 0
      ? await db
          .select({
            id: offer.id,
            candidateUserId: offer.candidateUserId,
            issuerNameAtIssue: offer.issuerNameAtIssue,
            role: offer.role,
            offerStatus: offer.offerStatus,
            verificationStatus: offer.verificationStatus,
            statusReason: offer.statusReason,
            annualCtc: offer.annualCtc,
          })
          .from(offer)
          .where(and(inArray(offer.candidateUserId, studentIds), isNull(offer.deletedAt)))
      : [];
  return { linkedStudents, studentOffers };
}

/** Groups verified CTCs by role and keeps only roles with enough offers to stay anonymous. */
export function buildRoleAggregates(offers: { role: string; verificationStatus: string; annualCtc: number }[]) {
  const byRole = new Map<string, number[]>();
  for (const o of offers) {
    if (o.verificationStatus === "Verified") {
      byRole.set(o.role, [...(byRole.get(o.role) ?? []), o.annualCtc]);
    }
  }
  return filterKAnonymousGroups(
    [...byRole.entries()].map(([role, ctcs]) => ({ role, ctcs, count: ctcs.length })),
    K_ANONYMITY_MIN,
  ).map((g) => ({ role: g.role, range: computeCompensationRange(g.ctcs) }));
}
