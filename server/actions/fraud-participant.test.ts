import { beforeEach, describe, expect, it, vi } from "vitest";
import { APPEAL_WINDOW_DAYS } from "@/lib/constants";
import { createFakeDb } from "@/tests/helpers/fake-db";
import { countOps, payloadsOf } from "@/tests/helpers/db-payloads";
import { makeSessionContext, makeStaffSession } from "@/tests/helpers/session-context";
import { companyCaseAnswerAction, fileAppealAction, respondToCaseAction } from "./fraud-participant";

let fake = createFakeDb();
const mocks = vi.hoisted(() => ({
  getSessionContext: vi.fn(),
  appendAuditEntry: vi.fn(),
  revalidatePath: vi.fn(),
}));

vi.mock("@/server/db", () => ({ getDb: () => fake.db }));
vi.mock("@/server/auth/guards", () => ({ getSessionContext: mocks.getSessionContext }));
vi.mock("@/server/audit/append-audit-entry", () => ({ appendAuditEntry: mocks.appendAuditEntry }));
vi.mock("next/cache", () => ({ revalidatePath: mocks.revalidatePath }));

const DAY = 86_400_000;

function form(fields: Record<string, string>): FormData {
  const data = new FormData();
  for (const [k, v] of Object.entries(fields)) data.set(k, v);
  return data;
}

beforeEach(() => {
  fake = createFakeDb();
  vi.clearAllMocks();
  mocks.getSessionContext.mockResolvedValue(makeSessionContext());
});

describe("respondToCaseAction", () => {
  const open = { id: "case-1", targetUserId: "user-1", status: "awaiting_response" };

  it("requires a session and a real response", async () => {
    mocks.getSessionContext.mockResolvedValueOnce(null);
    expect(await respondToCaseAction(form({ caseId: "case-1", targetResponse: "I did not do this" }))).toMatchObject({
      ok: false,
      error: { code: "UNAUTHENTICATED" },
    });
    expect(await respondToCaseAction(form({ caseId: "case-1", targetResponse: "no" }))).toMatchObject({
      ok: false,
      error: { code: "VALIDATION_ERROR" },
    });
    expect(fake.history).toHaveLength(0);
  });

  it("only lets the reported person answer a case that is open for response", async () => {
    fake.queue([{ ...open, targetUserId: "someone-else" }]);
    expect(await respondToCaseAction(form({ caseId: "case-1", targetResponse: "I did not do this" }))).toMatchObject({
      ok: false,
      error: { code: "NOT_FOUND" },
    });
    fake.queue([{ ...open, status: "decided" }]);
    expect(await respondToCaseAction(form({ caseId: "case-1", targetResponse: "I did not do this" }))).toMatchObject({
      ok: false,
      error: { code: "NOT_FOUND" },
    });
    fake.queue([]);
    expect(await respondToCaseAction(form({ caseId: "missing", targetResponse: "I did not do this" }))).toMatchObject({
      ok: false,
      error: { code: "NOT_FOUND" },
    });
    expect(countOps(fake, "update")).toBe(0);
  });

  it("saves the response, moves the case to review and audits", async () => {
    fake.queue([open]);
    expect(await respondToCaseAction(form({ caseId: "case-1", targetResponse: "  I did not do this  " }))).toEqual({ ok: true, data: null });
    expect(payloadsOf(fake, "update")).toEqual([{ targetResponse: "I did not do this", status: "under_review" }]);
    expect(mocks.appendAuditEntry).toHaveBeenCalledWith(expect.objectContaining({ action: "case.responded", entityId: "case-1" }));
    expect(mocks.revalidatePath).toHaveBeenCalledWith("/cases/case-1");

    fake = createFakeDb();
    fake.queue([{ ...open, status: "reported" }]);
    expect((await respondToCaseAction(form({ caseId: "case-1", targetResponse: "x".repeat(5000) }))).ok).toBe(true);
    expect(((payloadsOf(fake, "update") as Array<Record<string, unknown>>)[0].targetResponse as string).length).toBe(2000);
  });
});

describe("companyCaseAnswerAction", () => {
  const staffCase = { id: "case-1", targetOrgId: "org-1", targetType: "staff", companyResponse: null };

  beforeEach(() => {
    mocks.getSessionContext.mockResolvedValue(makeStaffSession());
  });

  it("requires an organization owner or admin", async () => {
    mocks.getSessionContext.mockResolvedValueOnce(null);
    expect(await companyCaseAnswerAction(form({ caseId: "case-1", companyResponse: "authorized" }))).toMatchObject({
      ok: false,
      error: { code: "FORBIDDEN" },
    });
    mocks.getSessionContext.mockResolvedValueOnce(makeSessionContext());
    expect(await companyCaseAnswerAction(form({ caseId: "case-1", companyResponse: "authorized" }))).toMatchObject({
      ok: false,
      error: { code: "FORBIDDEN" },
    });
    mocks.getSessionContext.mockResolvedValueOnce(makeStaffSession({ membership: { role: "member" } }));
    expect(await companyCaseAnswerAction(form({ caseId: "case-1", companyResponse: "authorized" }))).toMatchObject({
      ok: false,
      error: { code: "FORBIDDEN" },
    });
    expect(fake.history).toHaveLength(0);
  });

  it("accepts only the two allowed answers", async () => {
    expect(await companyCaseAnswerAction(form({ caseId: "case-1", companyResponse: "maybe" }))).toMatchObject({
      ok: false,
      error: { code: "VALIDATION_ERROR" },
    });
    expect(fake.history).toHaveLength(0);
  });

  it("cannot answer cases about another organization, other target types, or an already answered case", async () => {
    for (const row of [{ ...staffCase, targetOrgId: "org-other" }, { ...staffCase, targetType: "candidate" }, { ...staffCase, companyResponse: "authorized" }, undefined]) {
      fake.queue(row ? [row] : []);
      expect(await companyCaseAnswerAction(form({ caseId: "case-1", companyResponse: "acted_alone" }))).toMatchObject({
        ok: false,
        error: { code: "NOT_FOUND" },
      });
    }
    expect(countOps(fake, "update")).toBe(0);
  });

  it("records the company's answer with the caller's role", async () => {
    fake.queue([staffCase]);
    expect(await companyCaseAnswerAction(form({ caseId: "case-1", companyResponse: "acted_alone" }))).toEqual({ ok: true, data: null });
    expect(payloadsOf(fake, "update")).toEqual([{ companyResponse: "acted_alone" }]);
    expect(mocks.appendAuditEntry).toHaveBeenCalledWith(
      expect.objectContaining({ action: "case.company_answered", actorRole: "admin", payload: { answer: "acted_alone" } }),
    );
    expect(mocks.revalidatePath).toHaveBeenCalledWith("/cases/case-1");
  });
});

describe("fileAppealAction", () => {
  const decided = { id: "case-1", targetUserId: "user-1", status: "decided", decision: "suspension", decidedAt: new Date(Date.now() - DAY) };

  it("requires a session and a real appeal text", async () => {
    mocks.getSessionContext.mockResolvedValueOnce(null);
    expect(await fileAppealAction(form({ caseId: "case-1", appealText: "This is a mistake, please review" }))).toMatchObject({
      ok: false,
      error: { code: "UNAUTHENTICATED" },
    });
    expect(await fileAppealAction(form({ caseId: "case-1", appealText: "short" }))).toMatchObject({
      ok: false,
      error: { code: "VALIDATION_ERROR" },
    });
    expect(fake.history).toHaveLength(0);
  });

  it("only the sanctioned person can appeal their own case", async () => {
    fake.queue([{ ...decided, targetUserId: "someone-else" }]);
    expect(await fileAppealAction(form({ caseId: "case-1", appealText: "This is a mistake, please review" }))).toMatchObject({
      ok: false,
      error: { code: "NOT_FOUND" },
    });
    fake.queue([]);
    expect(await fileAppealAction(form({ caseId: "case-1", appealText: "This is a mistake, please review" }))).toMatchObject({
      ok: false,
      error: { code: "NOT_FOUND" },
    });
  });

  it("cannot appeal undecided or dismissed cases", async () => {
    for (const row of [{ ...decided, status: "reported" }, { ...decided, decidedAt: null }, { ...decided, decision: "dismissed" }]) {
      fake.queue([row]);
      expect(await fileAppealAction(form({ caseId: "case-1", appealText: "This is a mistake, please review" }))).toMatchObject({
        ok: false,
        error: { code: "INVALID_STATE" },
      });
    }
  });

  it("enforces the appeal window", async () => {
    fake.queue([{ ...decided, decidedAt: new Date(Date.now() - (APPEAL_WINDOW_DAYS + 1) * DAY) }]);
    expect(await fileAppealAction(form({ caseId: "case-1", appealText: "This is a mistake, please review" }))).toMatchObject({
      ok: false,
      error: { code: "APPEAL_EXPIRED" },
    });
    expect(countOps(fake, "update")).toBe(0);
  });

  it("files the appeal inside the window and audits", async () => {
    fake.queue([{ ...decided, decidedAt: new Date(Date.now() - (APPEAL_WINDOW_DAYS - 1) * DAY) }]);
    expect(await fileAppealAction(form({ caseId: "case-1", appealText: "  This is a mistake, please review  " }))).toEqual({
      ok: true,
      data: null,
    });
    const [update] = payloadsOf(fake, "update") as Array<Record<string, unknown>>;
    expect(update).toMatchObject({ status: "appealed", appealText: "This is a mistake, please review" });
    expect(update.appealFiledAt).toBeInstanceOf(Date);
    expect(mocks.appendAuditEntry).toHaveBeenCalledWith(expect.objectContaining({ action: "case.appealed", entityId: "case-1" }));
  });
});
