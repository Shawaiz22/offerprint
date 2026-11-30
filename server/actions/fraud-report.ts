"use server";

import { eq } from "drizzle-orm";
import { redirect } from "next/navigation";
import { z } from "zod";
import { appendAuditEntry } from "@/server/audit/append-audit-entry";
import { getSessionContext, type ActionResult, type SessionContext } from "@/server/auth/guards";
import { getDb } from "@/server/db";
import { caseEvidence, fraudCase, offer } from "@/server/db/schema";
import { storeEncryptedDocument } from "@/server/documents/store";
import { resolveReportTarget, type ResolvedReportTarget } from "@/server/fraud/resolve-report-target";
import { checkRateLimit } from "@/server/rate-limit";

const MAX_EVIDENCE_FILES = 3;

const reportSchema = z
  .object({
    targetType: z.enum(["candidate", "staff", "organization", "domain"]),
    targetIdentifier: z.string().trim().min(2).max(254),
    offerCode: z.string().trim().max(40).optional().or(z.literal("")),
    description: z.string().trim().min(10, "Describe what happened.").max(2000),
  })
  .strict();

/** Encrypts and stores up to three evidence files; stops at the first file that fails validation. */
async function storeEvidenceFiles(
  formData: FormData,
  ownerUserId: string,
): Promise<{ ok: true; documentIds: string[] } | { ok: false; message: string }> {
  const files = formData
    .getAll("evidenceFiles")
    .filter((f): f is File => f instanceof File && f.size > 0)
    .slice(0, MAX_EVIDENCE_FILES);

  const documentIds: string[] = [];
  for (const file of files) {
    const stored = await storeEncryptedDocument({ file, kind: "evidence", ownerUserId, orgId: null });
    if (!stored.ok) {
      return { ok: false, message: stored.message };
    }
    documentIds.push(stored.documentId);
  }
  return { ok: true, documentIds };
}

/** Inserts the reported case, one evidence row per stored file, and the audit entry in one transaction. */
async function createReportedCase(params: {
  reporter: SessionContext;
  report: z.infer<typeof reportSchema>;
  target: Extract<ResolvedReportTarget, { ok: true }>;
  offerId: string | null;
  documentIds: readonly string[];
}): Promise<string> {
  const { reporter, report, target } = params;
  return getDb().transaction(async (tx) => {
    const [fc] = await tx
      .insert(fraudCase)
      .values({
        source: "user",
        reportedByUserId: reporter.user.id,
        targetType: report.targetType,
        targetUserId: target.targetUserId,
        targetOrgId: target.targetOrgId,
        targetDomain: target.targetDomain,
        offerId: params.offerId,
        description: report.description,
        status: "reported",
        selfReported: target.selfReported,
      })
      .returning({ id: fraudCase.id });

    for (const docId of params.documentIds) {
      await tx.insert(caseEvidence).values({
        caseId: fc.id,
        documentId: docId,
        note: "Submitted with fraud report",
        strength: "strong",
        addedBy: reporter.user.id,
      });
    }

    await appendAuditEntry(
      {
        actorUserId: reporter.user.id,
        actorRole: reporter.user.kind,
        action: "case.reported",
        entityType: "fraud_case",
        entityId: fc.id,
        payload: { targetType: report.targetType, selfReported: target.selfReported },
      },
      tx,
    );
    return fc.id;
  });
}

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

  const target = await resolveReportTarget({
    targetType: parsed.data.targetType,
    identifier: parsed.data.targetIdentifier,
    reporter: ctx,
  });
  if (!target.ok) {
    return target;
  }

  const db = getDb();
  let offerId: string | null = null;
  if (parsed.data.offerCode) {
    const [off] = await db
      .select({ id: offer.id })
      .from(offer)
      .where(eq(offer.code, parsed.data.offerCode.toUpperCase()))
      .limit(1);
    offerId = off?.id ?? null;
  }

  const evidence = await storeEvidenceFiles(formData, ctx.user.id);
  if (!evidence.ok) {
    return { ok: false, error: { code: "INVALID_FILE", message: evidence.message } };
  }

  const caseId = await createReportedCase({
    reporter: ctx,
    report: parsed.data,
    target,
    offerId,
    documentIds: evidence.documentIds,
  });

  redirect(`/cases/${caseId}`);
}
