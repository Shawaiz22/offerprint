"use server";

import { eq } from "drizzle-orm";
import { revalidatePath } from "next/cache";
import { APPEAL_WINDOW_DAYS } from "@/lib/constants";
import { appendAuditEntry } from "@/server/audit/append-audit-entry";
import { getSessionContext, type ActionResult, type SessionContext } from "@/server/auth/guards";
import { getDb } from "@/server/db";
import { fraudCase } from "@/server/db/schema";

async function findCase(caseId: string) {
  const [fc] = await getDb().select().from(fraudCase).where(eq(fraudCase.id, caseId)).limit(1);
  return fc;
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

  const fc = await findCase(caseId);
  const open = fc?.status === "awaiting_response" || fc?.status === "reported";
  if (!fc || fc.targetUserId !== ctx.user.id || !open) {
    return { ok: false, error: { code: "NOT_FOUND", message: "Case not found." } };
  }

  await getDb()
    .update(fraudCase)
    .set({ targetResponse: responseText, status: "under_review" })
    .where(eq(fraudCase.id, fc.id));

  await appendAuditEntry({
    actorUserId: ctx.user.id,
    actorRole: ctx.user.kind,
    action: "case.responded",
    entityType: "fraud_case",
    entityId: fc.id,
    payload: {},
  });

  revalidatePath(`/cases/${fc.id}`);
  return { ok: true, data: null };
}

/** Returns the caller's organization id and role when they are its owner or an admin; otherwise null. */
function orgAdminScope(ctx: SessionContext): { orgId: string; role: "owner" | "admin" } | null {
  const role = ctx.membership?.role;
  if (!ctx.organization || (role !== "owner" && role !== "admin")) {
    return null;
  }
  return { orgId: ctx.organization.id, role };
}

/** Allows an org admin to answer whether a staff member acted alone or was authorized. */
export async function companyCaseAnswerAction(formData: FormData): Promise<ActionResult<null>> {
  const ctx = await getSessionContext();
  const scope = ctx ? orgAdminScope(ctx) : null;
  if (!ctx || !scope) {
    return { ok: false, error: { code: "FORBIDDEN", message: "Organization admin required." } };
  }

  const caseId = String(formData.get("caseId") ?? "");
  const answer = String(formData.get("companyResponse") ?? "");
  if (answer !== "acted_alone" && answer !== "authorized") {
    return { ok: false, error: { code: "VALIDATION_ERROR", message: "Invalid answer." } };
  }

  const fc = await findCase(caseId);
  if (!fc || fc.targetOrgId !== scope.orgId || fc.targetType !== "staff" || fc.companyResponse) {
    return { ok: false, error: { code: "NOT_FOUND", message: "Case not found." } };
  }

  await getDb().update(fraudCase).set({ companyResponse: answer }).where(eq(fraudCase.id, fc.id));

  await appendAuditEntry({
    actorUserId: ctx.user.id,
    actorRole: scope.role,
    action: "case.company_answered",
    entityType: "fraud_case",
    entityId: fc.id,
    payload: { answer },
  });

  revalidatePath(`/cases/${fc.id}`);
  return { ok: true, data: null };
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

  const fc = await findCase(caseId);
  if (!fc || fc.targetUserId !== ctx.user.id) {
    return { ok: false, error: { code: "NOT_FOUND", message: "Case not found." } };
  }
  if (fc.status !== "decided" || !fc.decidedAt || fc.decision === "dismissed") {
    return { ok: false, error: { code: "INVALID_STATE", message: "Case cannot be appealed." } };
  }

  const deadline = new Date(fc.decidedAt.getTime() + APPEAL_WINDOW_DAYS * 24 * 60 * 60_000);
  if (new Date() > deadline) {
    return { ok: false, error: { code: "APPEAL_EXPIRED", message: "14-day appeal window has passed." } };
  }

  await getDb()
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
