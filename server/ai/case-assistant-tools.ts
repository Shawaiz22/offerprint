import "server-only";
import { Type, type FunctionDeclaration } from "@google/genai";
import { and, desc, eq } from "drizzle-orm";
import { getDb, type AppDb } from "@/server/db";
import { auditEntry, caseEvidence, fraudCase, offer, submission } from "@/server/db/schema";

export const toolDeclarations: FunctionDeclaration[] = [
  {
    name: "get_case_overview",
    description: "Returns case type, target type, linked offer id, evidence ids, and untrusted report/appeal text.",
    parameters: { type: Type.OBJECT, properties: {} },
  },
  {
    name: "get_offer_record",
    description: "Returns issued/uploaded offer fields, statuses, issuer org id, and code.",
    parameters: {
      type: Type.OBJECT,
      properties: { offerId: { type: Type.STRING } },
      required: ["offerId"],
    },
  },
  {
    name: "get_submission",
    description: "Returns extracted fields, corrected fields, checks, and field results for a submission.",
    parameters: {
      type: Type.OBJECT,
      properties: { submissionId: { type: Type.STRING } },
      required: ["submissionId"],
    },
  },
  {
    name: "compare_fields",
    description: "Compares submission fields against its matched issued offer.",
    parameters: {
      type: Type.OBJECT,
      properties: { submissionId: { type: Type.STRING } },
      required: ["submissionId"],
    },
  },
  {
    name: "get_audit_trail",
    description: "Returns audit entries for an entity inside this case.",
    parameters: {
      type: Type.OBJECT,
      properties: {
        entityType: { type: Type.STRING },
        entityId: { type: Type.STRING },
      },
      required: ["entityType", "entityId"],
    },
  },
];

type CaseRow = typeof fraudCase.$inferSelect;
type EvidenceRow = typeof caseEvidence.$inferSelect;

/** The records a case assistant run may read, bound on the server to one case. */
export interface CaseScope {
  fraudCase: CaseRow;
  evidences: EvidenceRow[];
  allowedOfferIds: Set<string>;
  allowedSubmissionIds: Set<string>;
  allowedEntityIds: Set<string>;
}

/** Loads the case, its evidence and the offer and submission ids the assistant may read; null when the case is missing. */
export async function loadCaseScope(db: AppDb, caseId: string): Promise<CaseScope | null> {
  const [fc] = await db.select().from(fraudCase).where(eq(fraudCase.id, caseId)).limit(1);
  if (!fc) {
    return null;
  }

  const evidences = await db.select().from(caseEvidence).where(eq(caseEvidence.caseId, caseId));

  const allowedOfferIds = new Set<string>();
  const allowedSubmissionIds = new Set<string>();
  const allowedEntityIds = new Set<string>([fc.id]);
  if (fc.offerId) {
    allowedOfferIds.add(fc.offerId);
    allowedEntityIds.add(fc.offerId);
    const subs = await db
      .select({ id: submission.id, matchedOfferId: submission.matchedOfferId })
      .from(submission)
      .where(eq(submission.offerId, fc.offerId));
    for (const s of subs) {
      allowedSubmissionIds.add(s.id);
      allowedEntityIds.add(s.id);
      if (s.matchedOfferId) {
        allowedOfferIds.add(s.matchedOfferId);
        allowedEntityIds.add(s.matchedOfferId);
      }
    }
  }
  for (const e of evidences) {
    allowedEntityIds.add(e.id);
  }

  return { fraudCase: fc, evidences, allowedOfferIds, allowedSubmissionIds, allowedEntityIds };
}

/** Read-only tool runner for one case; records every id it returns so citations can be checked afterwards. */
export interface CaseToolRunner {
  execute: (name: string, args: Record<string, unknown>) => Promise<unknown>;
  returnedIds: Set<string>;
}

interface ToolContext {
  db: AppDb;
  scope: CaseScope;
  record: (id: string | null | undefined) => void;
}

type ToolArgs = Record<string, unknown>;

function caseOverview({ scope, record }: ToolContext) {
  const { fraudCase: fc, evidences } = scope;
  record(fc.id);
  record(fc.offerId);
  for (const e of evidences) record(e.id);
  for (const s of scope.allowedSubmissionIds) record(s);
  return {
    caseId: fc.id,
    source: fc.source,
    targetType: fc.targetType,
    targetDomain: fc.targetDomain,
    status: fc.status,
    offerId: fc.offerId,
    submissionIds: [...scope.allowedSubmissionIds],
    description: { untrustedText: fc.description },
    targetResponse: fc.targetResponse ? { untrustedText: fc.targetResponse } : null,
    evidences: evidences.map((e) => ({
      id: e.id,
      strength: e.strength,
      note: { untrustedText: e.note },
    })),
  };
}

async function offerRecord({ db, scope, record }: ToolContext, args: ToolArgs) {
  const offerId = String(args.offerId ?? "");
  if (!scope.allowedOfferIds.has(offerId)) return { error: "not_in_case" };
  const [off] = await db.select().from(offer).where(eq(offer.id, offerId)).limit(1);
  if (!off) return { error: "not_found" };
  record(off.id);
  return {
    id: off.id,
    code: off.code,
    source: off.source,
    issuerDomain: off.issuerDomain,
    issuerNameAtIssue: off.issuerNameAtIssue,
    role: off.role,
    annualCtc: off.annualCtc,
    offerStatus: off.offerStatus,
    verificationStatus: off.verificationStatus,
  };
}

async function loadScopedSubmission({ db, scope }: ToolContext, args: ToolArgs) {
  const submissionId = String(args.submissionId ?? "");
  if (!scope.allowedSubmissionIds.has(submissionId)) return { error: "not_in_case" as const };
  const [sub] = await db.select().from(submission).where(eq(submission.id, submissionId)).limit(1);
  return sub ? { sub } : { error: "not_found" as const };
}

async function submissionRecord(tool: ToolContext, args: ToolArgs) {
  const loaded = await loadScopedSubmission(tool, args);
  if ("error" in loaded) return loaded;
  const { sub } = loaded;
  tool.record(sub.id);
  tool.record(sub.offerId);
  tool.record(sub.matchedOfferId);
  return {
    id: sub.id,
    offerId: sub.offerId,
    matchedOfferId: sub.matchedOfferId,
    checks: sub.checks,
    fieldResults: sub.fieldResults,
  };
}

async function compareFields(tool: ToolContext, args: ToolArgs) {
  const loaded = await loadScopedSubmission(tool, args);
  if ("error" in loaded) return loaded;
  const { sub } = loaded;
  tool.record(sub.id);
  return { submissionId: sub.id, fieldResults: sub.fieldResults, corrected: sub.corrected };
}

async function auditTrail({ db, scope, record }: ToolContext, args: ToolArgs) {
  const entityType = String(args.entityType ?? "");
  const entityId = String(args.entityId ?? "");
  if (!scope.allowedEntityIds.has(entityId)) return { error: "not_in_case" };
  const entries = await db
    .select()
    .from(auditEntry)
    .where(and(eq(auditEntry.entityType, entityType), eq(auditEntry.entityId, entityId)))
    .orderBy(desc(auditEntry.seq))
    .limit(20);
  for (const e of entries) record(String(e.seq));
  return entries.map((e) => ({
    seq: e.seq,
    at: e.at.toISOString(),
    actorRole: e.actorRole,
    action: e.action,
    entityId: e.entityId,
  }));
}

const TOOL_HANDLERS: Record<string, (tool: ToolContext, args: ToolArgs) => unknown> = {
  get_case_overview: caseOverview,
  get_offer_record: offerRecord,
  get_submission: submissionRecord,
  compare_fields: compareFields,
  get_audit_trail: auditTrail,
};

/** Builds the fixed-allowlist tool runner; every lookup is limited to ids inside the case scope. */
export function createCaseToolRunner(scope: CaseScope): CaseToolRunner {
  const returnedIds = new Set<string>();
  const tool: ToolContext = {
    db: getDb(),
    scope,
    record: (id) => {
      if (id) returnedIds.add(id);
    },
  };

  return {
    returnedIds,
    execute: async (name, args) => {
      const handler = Object.hasOwn(TOOL_HANDLERS, name) ? TOOL_HANDLERS[name] : undefined;
      return handler ? handler(tool, args) : { error: "unknown_tool" };
    },
  };
}
