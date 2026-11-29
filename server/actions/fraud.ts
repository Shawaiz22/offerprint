"use server";

import { and, eq, gte, isNull, lte, ne } from "drizzle-orm";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { z } from "zod";
import { APPEAL_WINDOW_DAYS, RESPONSE_WINDOW_DAYS } from "@/lib/constants";
import { canDecideCase } from "@/lib/fraud/evidence-rule";
import { appendAuditEntry } from "@/server/audit/append-audit-entry";
import {
  getSessionContext,
  requirePlatformAdmin,
  type ActionResult,
} from "@/server/auth/guards";
import { getDb } from "@/server/db";
import {
  caseEvidence,
  dispute,
  fraudCase,
  notification,
  offer,
  organization,
  sanction,
  user,
} from "@/server/db/schema";
import { storeEncryptedDocument } from "@/server/documents/store";
import { checkRateLimit } from "@/server/rate-limit";

const reportSchema = z
  .object({
    targetType: z.enum(["candidate", "staff", "organization", "domain"]),
    targetIdentifier: z.string().trim().min(2).max(254),
    offerCode: z.string().trim().max(40).optional().or(z.literal("")),
    description: z.string().trim().min(10, "Describe what happened.").max(2000),
  })
  .strict();

/** Files a fraud report against a candidate, staff member, organization, or domain. */
export async function reportFraudAction(
  _prev: ActionResult<{ caseId: string }> | null,
  formData: FormData,
): Promise<ActionResult<{ caseId: string }>> {
  const ctx = await getSessionContext();
  if (!ctx) {
    return { ok: false, error: { code: "UNAUTHENTICATED", message: "Log in to continue." } };
  }

  const rl = await checkRateLimit("fraudReport", ctx.user.id);
  if (!rl.allowed) {
    return { ok: false, error: { code: "RATE_LIMITED", message: "Too many reports. Wait a few minutes." } };
  }

  const parsed = reportSchema.safeParse({
    targetType: formData.get("targetType"),
    targetIdentifier: formData.get("targetIdentifier"),
    offerCode: formData.get("offerCode") ?? "",
    description: formData.get("description"),
  });
  if (!parsed.success) {
    return {
      ok: false,
      error: {
        code: "VALIDATION_ERROR",
        message: parsed.error.issues[0]?.message ?? "Check report fields.",
      },
    };
  }

  const db = getDb();
  let targetUserId: string | null = null;
  let targetOrgId: string | null = null;
  let targetDomain: string | null = null;
  let selfReported = false;

  const ident = parsed.data.targetIdentifier.toLowerCase();
  if (parsed.data.targetType === "candidate" || parsed.data.targetType === "staff") {
    const [u] = await db.select().from(user).where(eq(user.email, ident)).limit(1);
    if (!u) {
      return { ok: false, error: { code: "NOT_FOUND", message: "No user found with that email." } };
    }
    targetUserId = u.id;
    if (
      parsed.data.targetType === "staff" &&
      ctx.organization &&
      (ctx.membership?.role === "owner" || ctx.membership?.role === "admin")
    ) {
      selfReported = true;
      targetOrgId = ctx.organization.id;
    }
  } else if (parsed.data.targetType === "organization") {
    const [o] = await db
      .select()
      .from(organization)
      .where(eq(organization.primaryDomain, ident))
      .limit(1);
    if (!o) {
      return { ok: false, error: { code: "NOT_FOUND", message: "No organization found for that domain." } };
    }
    targetOrgId = o.id;
    targetDomain = o.primaryDomain;
  } else {
    targetDomain = ident;
  }

  let offerId: string | null = null;
  if (parsed.data.offerCode) {
    const [off] = await db
      .select({ id: offer.id })
      .from(offer)
      .where(eq(offer.code, parsed.data.offerCode.toUpperCase()))
      .limit(1);
    offerId = off?.id ?? null;
  }

  const evidenceFiles = formData
    .getAll("evidenceFiles")
    .filter((f): f is File => f instanceof File && f.size > 0)
    .slice(0, 3);

  const storedDocIds: string[] = [];
  for (const file of evidenceFiles) {
    const stored = await storeEncryptedDocument({
      file,
      kind: "evidence",
      ownerUserId: ctx.user.id,
      orgId: null,
    });
    if (!stored.ok) {
      return { ok: false, error: { code: "INVALID_FILE", message: stored.message } };
    }
    storedDocIds.push(stored.documentId);
  }

  const [created] = await db.transaction(async (tx) => {
    const [fc] = await tx
      .insert(fraudCase)
      .values({
        source: "user",
        reportedByUserId: ctx.user.id,
        targetType: parsed.data.targetType,
        targetUserId,
        targetOrgId,
        targetDomain,
        offerId,
        description: parsed.data.description,
        status: "reported",
        selfReported,
      })
      .returning({ id: fraudCase.id });

    for (const docId of storedDocIds) {
      await tx.insert(caseEvidence).values({
        caseId: fc.id,
        documentId: docId,
        note: "Submitted with fraud report",
        strength: "strong",
        addedBy: ctx.user.id,
      });
    }

    await appendAuditEntry(
      {
        actorUserId: ctx.user.id,
        actorRole: ctx.user.kind,
        action: "case.reported",
        entityType: "fraud_case",
        entityId: fc.id,
        payload: { targetType: parsed.data.targetType, selfReported },
      },
      tx,
    );

    return [fc];
  });

  redirect(`/cases/${created.id}`);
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

  let phoneHash: string | null = null;
  if (fc.targetUserId) {
    const [u] = await db
      .select({ phoneHash: user.phoneHash })
      .from(user)
      .where(eq(user.id, fc.targetUserId))
      .limit(1);
    phoneHash = u?.phoneHash ?? null;
  }

  const dueAt = new Date(Date.now() + RESPONSE_WINDOW_DAYS * 24 * 60 * 60_000);

  await db.transaction(async (tx) => {
    await tx
      .update(fraudCase)
      .set({ status: "awaiting_response", responseDueAt: dueAt })
      .where(eq(fraudCase.id, fc.id));

    await tx.insert(sanction).values({
      subjectType:
        fc.targetType === "organization"
          ? "organization"
          : fc.targetType === "domain"
            ? "domain"
            : "user",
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

/** Allows the accused user to submit their response to an open case. */
export async function respondToCaseAction(formData: FormData): Promise<ActionResult<null>> {
  const ctx = await getSessionContext();
  if (!ctx) return { ok: false, error: { code: "UNAUTHENTICATED", message: "Log in." } };

  const caseId = String(formData.get("caseId") ?? "");
  const responseText = String(formData.get("targetResponse") ?? "").trim().slice(0, 2000);
  if (responseText.length < 5) {
    return { ok: false, error: { code: "VALIDATION_ERROR", message: "Enter your response." } };
  }

  const db = getDb();
  await db
    .update(fraudCase)
    .set({ targetResponse: responseText, status: "under_review" })
    .where(eq(fraudCase.id, caseId));

  await appendAuditEntry({
    actorUserId: ctx.user.id,
    actorRole: ctx.user.kind,
    action: "case.responded",
    entityType: "fraud_case",
    entityId: caseId,
    payload: {},
  });

  revalidatePath(`/cases/${caseId}`);
  return { ok: true, data: null };
}

/** Allows an org admin to answer whether a staff member acted alone or was authorized. */
export async function companyCaseAnswerAction(formData: FormData): Promise<ActionResult<null>> {
  const ctx = await getSessionContext();
  if (!ctx || !ctx.organization) {
    return { ok: false, error: { code: "FORBIDDEN", message: "Organization admin required." } };
  }

  const caseId = String(formData.get("caseId") ?? "");
  const answer = String(formData.get("companyResponse") ?? "");
  if (answer !== "acted_alone" && answer !== "authorized") {
    return { ok: false, error: { code: "VALIDATION_ERROR", message: "Invalid answer." } };
  }

  const db = getDb();
  await db
    .update(fraudCase)
    .set({ companyResponse: answer })
    .where(eq(fraudCase.id, caseId));

  await appendAuditEntry({
    actorUserId: ctx.user.id,
    actorRole: ctx.membership?.role ?? "admin",
    action: "case.company_answered",
    entityType: "fraud_case",
    entityId: caseId,
    payload: { answer },
  });

  revalidatePath(`/cases/${caseId}`);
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
  const decision = String(formData.get("decision") ?? "") as
    | "dismissed"
    | "warning"
    | "suspension"
    | "blacklist";
  const reason = String(formData.get("reason") ?? "").trim().slice(0, 1000);
  const suspensionDays = Math.max(1, Math.min(365, Number(formData.get("suspensionDays") ?? 30)));

  if (!["dismissed", "warning", "suspension", "blacklist"].includes(decision)) {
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

  let phoneHash: string | null = null;
  if (fc.targetUserId) {
    const [u] = await db
      .select({ phoneHash: user.phoneHash })
      .from(user)
      .where(eq(user.id, fc.targetUserId))
      .limit(1);
    phoneHash = u?.phoneHash ?? null;
  }

  const now = new Date();
  const endsAt =
    decision === "suspension" ? new Date(now.getTime() + suspensionDays * 24 * 60 * 60_000) : null;
  const reviewAt =
    decision === "blacklist" ? new Date(now.getTime() + 365 * 24 * 60 * 60_000) : null;

  await db.transaction(async (tx) => {
    // Lift any temporary freeze from this case
    await tx
      .update(sanction)
      .set({ liftedAt: now })
      .where(and(eq(sanction.caseId, fc.id), eq(sanction.level, "freeze"), isNull(sanction.liftedAt)));

    await tx
      .update(fraudCase)
      .set({
        status: "decided",
        decision,
        decisionReason: reason,
        decidedBy: admin.user.id,
        decidedAt: now,
      })
      .where(eq(fraudCase.id, fc.id));

    if (decision !== "dismissed") {
      await tx.insert(sanction).values({
        subjectType:
          fc.targetType === "organization"
            ? "organization"
            : fc.targetType === "domain"
              ? "domain"
              : "user",
        userId: fc.targetUserId,
        orgId: fc.targetOrgId,
        domain: fc.targetDomain,
        phoneHash,
        level: decision,
        startsAt: now,
        endsAt,
        reviewAt,
        caseId: fc.id,
      });

      // SPEC 9.4: If organization is suspended or blacklisted, revert its verified offers in fraud period
      if (
        fc.targetType === "organization" &&
        fc.targetOrgId &&
        (decision === "suspension" || decision === "blacklist")
      ) {
        await tx
          .update(organization)
          .set({ status: "suspended" })
          .where(eq(organization.id, fc.targetOrgId));

        const periodStart = fc.fraudPeriodStart ?? new Date(now.getTime() - 90 * 24 * 60 * 60_000);
        const periodEnd = fc.fraudPeriodEnd ?? now;

        await tx
          .update(offer)
          .set({ verificationStatus: "Pending Verification", statusReason: "Issuer suspended" })
          .where(
            and(
              eq(offer.orgId, fc.targetOrgId),
              eq(offer.verificationStatus, "Verified"),
              gte(offer.createdAt, periodStart),
              lte(offer.createdAt, periodEnd),
            ),
          );
      }
    }

    if (fc.targetUserId) {
      await tx.insert(notification).values({
        userId: fc.targetUserId,
        type: "case.decided",
        title: `Case decision: ${decision}`,
        body: reason,
        href: `/cases/${fc.id}`,
      });
    }

    await appendAuditEntry(
      {
        actorUserId: admin.user.id,
        actorRole: "platform_admin",
        action: "case.decided",
        entityType: "fraud_case",
        entityId: fc.id,
        payload: { decision },
      },
      tx,
    );
  });

  revalidatePath(`/admin/cases/${fc.id}`);
  revalidatePath("/admin");
  return { ok: true, data: { message: `Case decided: ${decision}.` } };
}

/** Files an appeal within 14 days of a case decision. */
export async function fileAppealAction(formData: FormData): Promise<ActionResult<null>> {
  const ctx = await getSessionContext();
  if (!ctx) return { ok: false, error: { code: "UNAUTHENTICATED", message: "Log in." } };

  const caseId = String(formData.get("caseId") ?? "");
  const appealText = String(formData.get("appealText") ?? "").trim().slice(0, 2000);
  if (appealText.length < 10) {
    return { ok: false, error: { code: "VALIDATION_ERROR", message: "Explain your appeal." } };
  }

  const db = getDb();
  const [fc] = await db.select().from(fraudCase).where(eq(fraudCase.id, caseId)).limit(1);
  if (!fc || fc.status !== "decided" || !fc.decidedAt) {
    return { ok: false, error: { code: "INVALID_STATE", message: "Case cannot be appealed." } };
  }

  const deadline = new Date(fc.decidedAt.getTime() + APPEAL_WINDOW_DAYS * 24 * 60 * 60_000);
  if (new Date() > deadline) {
    return { ok: false, error: { code: "APPEAL_EXPIRED", message: "14-day appeal window has passed." } };
  }

  await db
    .update(fraudCase)
    .set({ status: "appealed", appealText, appealFiledAt: new Date() })
    .where(eq(fraudCase.id, fc.id));

  await appendAuditEntry({
    actorUserId: ctx.user.id,
    actorRole: ctx.user.kind,
    action: "case.appealed",
    entityType: "fraud_case",
    entityId: fc.id,
    payload: {},
  });

  revalidatePath(`/cases/${fc.id}`);
  return { ok: true, data: null };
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
      .set({
        status: "closed",
        appealDecision,
        appealDecidedBy: admin.user.id,
        appealDecidedAt: now,
      })
      .where(eq(fraudCase.id, fc.id));

    if (appealDecision === "reinstated") {
      await tx
        .update(sanction)
        .set({ liftedAt: now })
        .where(and(eq(sanction.caseId, fc.id), isNull(sanction.liftedAt)));

      if (fc.targetType === "organization" && fc.targetOrgId) {
        await tx
          .update(organization)
          .set({ status: "verified" })
          .where(eq(organization.id, fc.targetOrgId));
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

/** Resolves an open dispute on an offer. */
export async function resolveDisputeAction(formData: FormData): Promise<ActionResult<null>> {
  const ctx = await getSessionContext();
  if (!ctx) return { ok: false, error: { code: "UNAUTHENTICATED", message: "Log in." } };

  const disputeId = String(formData.get("disputeId") ?? "");
  const status = String(formData.get("status") ?? "");
  const resolution = String(formData.get("resolution") ?? "").trim().slice(0, 500);
  if (
    !disputeId ||
    (status !== "resolved_for_raiser" && status !== "resolved_against_raiser") ||
    resolution.length < 3
  ) {
    return { ok: false, error: { code: "VALIDATION_ERROR", message: "Provide a resolution." } };
  }

  const db = getDb();
  await db
    .update(dispute)
    .set({ status, resolution, resolvedBy: ctx.user.id })
    .where(eq(dispute.id, disputeId));

  await appendAuditEntry({
    actorUserId: ctx.user.id,
    actorRole: ctx.user.kind,
    action: "dispute.resolved",
    entityType: "dispute",
    entityId: disputeId,
    payload: { status },
  });

  revalidatePath("/admin");
  return { ok: true, data: null };
}
