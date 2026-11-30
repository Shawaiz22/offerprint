import "server-only";
import { and, eq, gte, isNull, lte } from "drizzle-orm";
import type { CaseDecision } from "@/lib/fraud/evidence-rule";
import { appendAuditEntry } from "@/server/audit/append-audit-entry";
import type { AppDb } from "@/server/db";
import { fraudCase, notification, offer, organization, sanction } from "@/server/db/schema";
import { sanctionSubjectType } from "@/server/fraud/sanction-subject";

type Tx = Parameters<Parameters<AppDb["transaction"]>[0]>[0];
type CaseRow = typeof fraudCase.$inferSelect;

export const CASE_DECISIONS: readonly CaseDecision[] = ["dismissed", "warning", "suspension", "blacklist"];

const DAY_MS = 24 * 60 * 60_000;
const BLACKLIST_REVIEW_DAYS = 365;
const DEFAULT_FRAUD_PERIOD_DAYS = 90;

export interface ApplyDecisionParams {
  fc: CaseRow;
  decision: CaseDecision;
  reason: string;
  adminId: string;
  phoneHash: string | null;
  suspensionDays: number;
  now: Date;
}

/** SPEC 9.4: a suspended or blacklisted organization loses its Verified offers from the fraud period until reviewed. */
async function suspendOrganizationAndRevertOffers(tx: Tx, fc: CaseRow, orgId: string, now: Date): Promise<void> {
  await tx.update(organization).set({ status: "suspended" }).where(eq(organization.id, orgId));

  const periodStart = fc.fraudPeriodStart ?? new Date(now.getTime() - DEFAULT_FRAUD_PERIOD_DAYS * DAY_MS);
  const periodEnd = fc.fraudPeriodEnd ?? now;

  await tx
    .update(offer)
    .set({ verificationStatus: "Pending Verification", statusReason: "Issuer suspended" })
    .where(
      and(
        eq(offer.orgId, orgId),
        eq(offer.verificationStatus, "Verified"),
        gte(offer.createdAt, periodStart),
        lte(offer.createdAt, periodEnd),
      ),
    );
}

async function recordSanction(tx: Tx, p: ApplyDecisionParams, level: Exclude<CaseDecision, "dismissed">) {
  const { fc, now } = p;
  await tx.insert(sanction).values({
    subjectType: sanctionSubjectType(fc.targetType),
    userId: fc.targetUserId,
    orgId: fc.targetOrgId,
    domain: fc.targetDomain,
    phoneHash: p.phoneHash,
    level,
    startsAt: now,
    endsAt: level === "suspension" ? new Date(now.getTime() + p.suspensionDays * DAY_MS) : null,
    reviewAt: level === "blacklist" ? new Date(now.getTime() + BLACKLIST_REVIEW_DAYS * DAY_MS) : null,
    caseId: fc.id,
  });

  const severe = level === "suspension" || level === "blacklist";
  if (fc.targetType === "organization" && fc.targetOrgId && severe) {
    await suspendOrganizationAndRevertOffers(tx, fc, fc.targetOrgId, now);
  }
}

/** Lifts the case's freeze, stores the decision, applies the graded sanction, notifies the target and audits; call inside a transaction. */
export async function applyCaseDecision(tx: Tx, p: ApplyDecisionParams): Promise<void> {
  const { fc, decision, now } = p;

  await tx
    .update(sanction)
    .set({ liftedAt: now })
    .where(and(eq(sanction.caseId, fc.id), eq(sanction.level, "freeze"), isNull(sanction.liftedAt)));

  await tx
    .update(fraudCase)
    .set({
      status: "decided",
      decision,
      decisionReason: p.reason,
      decidedBy: p.adminId,
      decidedAt: now,
    })
    .where(eq(fraudCase.id, fc.id));

  if (decision !== "dismissed") {
    await recordSanction(tx, p, decision);
  }

  if (fc.targetUserId) {
    await tx.insert(notification).values({
      userId: fc.targetUserId,
      type: "case.decided",
      title: `Case decision: ${decision}`,
      body: p.reason,
      href: `/cases/${fc.id}`,
    });
  }

  await appendAuditEntry(
    {
      actorUserId: p.adminId,
      actorRole: "platform_admin",
      action: "case.decided",
      entityType: "fraud_case",
      entityId: fc.id,
      payload: { decision },
    },
    tx,
  );
}
