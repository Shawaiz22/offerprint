"use server";

import { and, eq, isNull, ne } from "drizzle-orm";
import { revalidatePath } from "next/cache";
import { RESPONSE_WINDOW_DAYS } from "@/lib/constants";
import { canDecideCase, type CaseDecision } from "@/lib/fraud/evidence-rule";
import { appendAuditEntry } from "@/server/audit/append-audit-entry";
import { requirePlatformAdmin, type ActionResult } from "@/server/auth/guards";
import { getDb } from "@/server/db";
import { caseEvidence, fraudCase, notification, organization, sanction, user } from "@/server/db/schema";
import { applyCaseDecision, CASE_DECISIONS } from "@/server/fraud/apply-decision";
import { lookupTargetPhoneHash, sanctionSubjectType } from "@/server/fraud/sanction-subject";

const DEFAULT_SUSPENSION_DAYS = 30;
const MAX_SUSPENSION_DAYS = 365;

function isCaseDecision(value: string): value is CaseDecision {
  return CASE_DECISIONS.some((d) => d === value);
}

/** Reads the suspension length in days, defaulting to 30 and clamping to 1..365. */
function readSuspensionDays(formData: FormData): number {
  const raw = Number(formData.get("suspensionDays") ?? DEFAULT_SUSPENSION_DAYS);
  return Math.max(1, Math.min(MAX_SUSPENSION_DAYS, Number.isFinite(raw) ? raw : DEFAULT_SUSPENSION_DAYS));
}

/** Freezes trust actions on a case target and opens the 7-day response window (platform_admin only). */
export async function freezeCaseTargetAction(formData: FormData): Promise<ActionResult<null>> {
  const adminRes = await requirePlatformAdmin();
  if (!adminRes.ok) return adminRes;
  const admin = adminRes.data;

  const caseId = String(formData.get("caseId") ?? "");
  const db = getDb();
  const [fc] = await db.select().from(fraudCase).where(eq(fraudCase.id, caseId)).limit(1);
  if (!fc) return { ok: false, error: { code: "NOT_FOUND", message: "Case not found." } };

  const phoneHash = await lookupTargetPhoneHash(fc.targetUserId);
  const dueAt = new Date(Date.now() + RESPONSE_WINDOW_DAYS * 24 * 60 * 60_000);

  await db.transaction(async (tx) => {
    await tx
      .update(fraudCase)
      .set({ status: "awaiting_response", responseDueAt: dueAt })
      .where(eq(fraudCase.id, fc.id));

    await tx.insert(sanction).values({
      subjectType: sanctionSubjectType(fc.targetType),
      userId: fc.targetUserId,
      orgId: fc.targetOrgId,
      domain: fc.targetDomain,
      phoneHash,
      level: "freeze",
      caseId: fc.id,
    });

    if (fc.targetUserId) {
      await tx.insert(notification).values({
        userId: fc.targetUserId,
        type: "case.opened",
        title: "A case is open for your response",
        body: `Respond within ${RESPONSE_WINDOW_DAYS} days with your explanation and evidence.`,
        href: `/cases/${fc.id}`,
      });
    }

    await appendAuditEntry(
      {
        actorUserId: admin.user.id,
        actorRole: "platform_admin",
        action: "case.frozen",
        entityType: "fraud_case",
        entityId: fc.id,
        payload: {},
      },
      tx,
    );
  });

  revalidatePath(`/admin/cases/${fc.id}`);
  return { ok: true, data: null };
}

/** Decides a fraud case with evidence rules and applies graded sanctions (platform_admin only). */
export async function decideCaseAction(
  _prev: ActionResult<{ message: string }> | null,
  formData: FormData,
): Promise<ActionResult<{ message: string }>> {
  const adminRes = await requirePlatformAdmin();
  if (!adminRes.ok) return adminRes;
  const admin = adminRes.data;

  const caseId = String(formData.get("caseId") ?? "");
  const decision = String(formData.get("decision") ?? "");
  const reason = String(formData.get("reason") ?? "").trim().slice(0, 1000);
  if (!isCaseDecision(decision)) {
    return { ok: false, error: { code: "VALIDATION_ERROR", message: "Invalid decision." } };
  }

  const db = getDb();
  const [fc] = await db.select().from(fraudCase).where(eq(fraudCase.id, caseId)).limit(1);
  if (!fc) return { ok: false, error: { code: "NOT_FOUND", message: "Case not found." } };

  const evidences = await db
    .select({ strength: caseEvidence.strength })
    .from(caseEvidence)
    .where(eq(caseEvidence.caseId, fc.id));

  const ruleCheck = canDecideCase({ decision, reason, evidences });
  if (!ruleCheck.allowed) {
    return { ok: false, error: { code: "EVIDENCE_RULE", message: ruleCheck.reason } };
  }

  const phoneHash = await lookupTargetPhoneHash(fc.targetUserId);
  await db.transaction(async (tx) => {
    await applyCaseDecision(tx, {
      fc,
      decision,
      reason,
      adminId: admin.user.id,
      phoneHash,
      suspensionDays: readSuspensionDays(formData),
      now: new Date(),
    });
  });

  revalidatePath(`/admin/cases/${fc.id}`);
  revalidatePath("/admin");
  return { ok: true, data: { message: `Case decided: ${decision}.` } };
}

/** Decides an appeal, requiring a different platform admin when more than one exists. */
export async function decideAppealAction(formData: FormData): Promise<ActionResult<null>> {
  const adminRes = await requirePlatformAdmin();
  if (!adminRes.ok) return adminRes;
  const admin = adminRes.data;

  const caseId = String(formData.get("caseId") ?? "");
  const appealDecision = String(formData.get("appealDecision") ?? "");
  if (appealDecision !== "upheld" && appealDecision !== "reinstated") {
    return { ok: false, error: { code: "VALIDATION_ERROR", message: "Invalid appeal decision." } };
  }

  const db = getDb();
  const [fc] = await db.select().from(fraudCase).where(eq(fraudCase.id, caseId)).limit(1);
  if (!fc || fc.status !== "appealed") {
    return { ok: false, error: { code: "NOT_FOUND", message: "Appealed case not found." } };
  }

  const otherAdmins = await db
    .select({ id: user.id })
    .from(user)
    .where(and(eq(user.kind, "platform_admin"), ne(user.id, admin.user.id)))
    .limit(1);
  if (otherAdmins.length > 0 && fc.decidedBy === admin.user.id) {
    return {
      ok: false,
      error: {
        code: "DIFFERENT_ADMIN_REQUIRED",
        message: "A different platform admin must decide this appeal.",
      },
    };
  }

  const now = new Date();
  await db.transaction(async (tx) => {
    await tx
      .update(fraudCase)
      .set({ status: "closed", appealDecision, appealDecidedBy: admin.user.id, appealDecidedAt: now })
      .where(eq(fraudCase.id, fc.id));

    if (appealDecision === "reinstated") {
      await tx
        .update(sanction)
        .set({ liftedAt: now })
        .where(and(eq(sanction.caseId, fc.id), isNull(sanction.liftedAt)));

      if (fc.targetType === "organization" && fc.targetOrgId) {
        await tx.update(organization).set({ status: "verified" }).where(eq(organization.id, fc.targetOrgId));
      }
    }

    if (fc.targetUserId) {
      await tx.insert(notification).values({
        userId: fc.targetUserId,
        type: "case.appeal_decided",
        title: `Appeal ${appealDecision}`,
        body: `Your appeal was ${appealDecision}.`,
        href: `/cases/${fc.id}`,
      });
    }

    await appendAuditEntry(
      {
        actorUserId: admin.user.id,
        actorRole: "platform_admin",
        action: "case.appeal_decided",
        entityType: "fraud_case",
        entityId: fc.id,
        payload: { appealDecision },
      },
      tx,
    );
  });

  revalidatePath(`/admin/cases/${fc.id}`);
  return { ok: true, data: null };
}
