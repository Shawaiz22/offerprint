import "server-only";
import { and, asc, eq, gt, isNull, sql } from "drizzle-orm";
import { K_ANONYMITY_MIN } from "@/lib/constants";
import { GENESIS_PREV_HASH, verifyAuditChain } from "@/lib/crypto/audit-chain";
import {
  computeCompensationRange,
  filterKAnonymousGroups,
} from "@/lib/insights/k-anonymity";
import { getDb } from "@/server/db";
import { auditEntry, offer, organization } from "@/server/db/schema";

export interface RoleCompensationAggregate {
  orgName: string;
  role: string;
  count: number;
  minCtc: number;
  medianCtc: number;
  maxCtc: number;
}

/** Returns k-anonymous (count >= 3) verified offer compensation ranges by company and role. */
export async function getVerifiedRoleAggregates(): Promise<RoleCompensationAggregate[]> {
  const db = getDb();
  const rows = await db
    .select({
      orgName: offer.issuerNameAtIssue,
      role: offer.role,
      annualCtc: offer.annualCtc,
    })
    .from(offer)
    .where(and(eq(offer.verificationStatus, "Verified"), isNull(offer.deletedAt)));

  const grouped = new Map<string, { orgName: string; role: string; ctcs: number[] }>();
  for (const r of rows) {
    const key = `${r.orgName.toLowerCase()}::${r.role.toLowerCase()}`;
    const entry = grouped.get(key) ?? { orgName: r.orgName, role: r.role, ctcs: [] };
    entry.ctcs.push(r.annualCtc);
    grouped.set(key, entry);
  }

  const rawGroups = [...grouped.values()].map((g) => ({
    ...g,
    count: g.ctcs.length,
  }));

  const safeGroups = filterKAnonymousGroups(rawGroups, K_ANONYMITY_MIN);
  return safeGroups
    .map((g) => {
      const range = computeCompensationRange(g.ctcs);
      return {
        orgName: g.orgName,
        role: g.role,
        count: g.count,
        minCtc: range?.min ?? 0,
        medianCtc: range?.median ?? 0,
        maxCtc: range?.max ?? 0,
      };
    })
    .sort((a, b) => b.count - a.count);
}

/** Returns SQL aggregate stats for the platform admin dashboard. */
export async function getPlatformStats() {
  const db = getDb();
  const orgRates = await db
    .select({
      orgName: organization.displayName,
      totalOffers: sql<number>`count(${offer.id})::int`,
      verifiedCount: sql<number>`count(*) filter (where ${offer.verificationStatus} = 'Verified')::int`,
      acceptedCount: sql<number>`count(*) filter (where ${offer.offerStatus} = 'Accepted' or ${offer.offerStatus} = 'Joined')::int`,
      withdrawnCount: sql<number>`count(*) filter (where ${offer.offerStatus} = 'Withdrawn')::int`,
    })
    .from(organization)
    .leftJoin(offer, and(eq(offer.orgId, organization.id), isNull(offer.deletedAt)))
    .where(eq(organization.status, "verified"))
    .groupBy(organization.id, organization.displayName);

  return orgRates;
}

/** Verifies the entire audit chain in pages of 1000 rows and returns OK or the first broken seq. */
export async function runFullAuditChainCheck(): Promise<
  | { ok: true; checkedCount: number }
  | { ok: false; brokenSeq: number; reason: string }
> {
  const db = getDb();
  let lastSeq = 0;
  let expectedPrevHash = GENESIS_PREV_HASH;
  let totalChecked = 0;

  while (true) {
    const page = await db
      .select()
      .from(auditEntry)
      .where(gt(auditEntry.seq, lastSeq))
      .orderBy(asc(auditEntry.seq))
      .limit(1000);

    if (page.length === 0) {
      break;
    }

    const res = verifyAuditChain(page, expectedPrevHash);
    if (!res.ok) {
      return res;
    }

    totalChecked += page.length;
    expectedPrevHash = res.lastHash;
    lastSeq = page[page.length - 1].seq;

    if (page.length < 1000) {
      break;
    }
  }

  return { ok: true, checkedCount: totalChecked };
}
