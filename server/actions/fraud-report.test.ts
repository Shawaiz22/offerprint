import { beforeEach, describe, expect, it, vi } from "vitest";
import { createFakeDb } from "@/tests/helpers/fake-db";
import { countOps, payloadsOf } from "@/tests/helpers/db-payloads";
import { makeSessionContext, makeStaffSession } from "@/tests/helpers/session-context";
import { reportFraudAction } from "./fraud-report";

let fake = createFakeDb();
const mocks = vi.hoisted(() => ({
  getSessionContext: vi.fn(),
  checkRateLimit: vi.fn(),
  storeEncryptedDocument: vi.fn(),
  appendAuditEntry: vi.fn(),
}));

vi.mock("@/server/db", () => ({ getDb: () => fake.db }));
vi.mock("@/server/auth/guards", () => ({ getSessionContext: mocks.getSessionContext }));
vi.mock("@/server/rate-limit", () => ({ checkRateLimit: mocks.checkRateLimit }));
vi.mock("@/server/documents/store", () => ({ storeEncryptedDocument: mocks.storeEncryptedDocument }));
vi.mock("@/server/audit/append-audit-entry", () => ({ appendAuditEntry: mocks.appendAuditEntry }));
vi.mock("next/navigation", () => ({
  redirect: (url: string) => {
    throw new Error(`REDIRECT:${url}`);
  },
}));

const DESCRIPTION = "They asked me to pay a fee before joining.";

function form(fields: Record<string, string>, files: File[] = []): FormData {
  const data = new FormData();
  const base: Record<string, string> = {
    targetType: "candidate",
    targetIdentifier: "Scammer@Evil.Example",
    description: DESCRIPTION,
    ...fields,
  };
  for (const [k, v] of Object.entries(base)) data.set(k, v);
  for (const f of files) data.append("evidenceFiles", f);
  return data;
}

async function run(data: FormData) {
  try {
    return await reportFraudAction(null, data);
  } catch (error) {
    return error instanceof Error ? error.message : "unknown";
  }
}

function inserts(): Array<Record<string, unknown>> {
  return payloadsOf(fake, "insert") as Array<Record<string, unknown>>;
}

describe("reportFraudAction", () => {
  beforeEach(() => {
    fake = createFakeDb();
    vi.clearAllMocks();
    mocks.getSessionContext.mockResolvedValue(makeSessionContext());
    mocks.checkRateLimit.mockResolvedValue({ allowed: true });
    mocks.storeEncryptedDocument.mockResolvedValue({ ok: true, documentId: "doc-1" });
  });

  it("requires a session and applies the per-user fraud report rate limit", async () => {
    mocks.getSessionContext.mockResolvedValueOnce(null);
    expect(await run(form({}))).toMatchObject({ ok: false, error: { code: "UNAUTHENTICATED" } });

    mocks.checkRateLimit.mockResolvedValueOnce({ allowed: false });
    expect(await run(form({}))).toMatchObject({ ok: false, error: { code: "RATE_LIMITED" } });
    expect(mocks.checkRateLimit).toHaveBeenCalledWith("fraudReport", "user-1");
    expect(fake.history).toHaveLength(0);
  });

  it("validates the report fields", async () => {
    expect(await run(form({ description: "too short" }))).toMatchObject({
      ok: false,
      error: { code: "VALIDATION_ERROR", message: "Describe what happened." },
    });
    expect(await run(form({ targetType: "alien" }))).toMatchObject({ ok: false, error: { code: "VALIDATION_ERROR" } });
    expect(await run(form({ targetIdentifier: "x" }))).toMatchObject({ ok: false, error: { code: "VALIDATION_ERROR" } });
    expect(fake.history).toHaveLength(0);
  });

  it("reports an unknown user without creating a case", async () => {
    fake.queue([]);
    expect(await run(form({}))).toMatchObject({ ok: false, error: { code: "NOT_FOUND", message: "No user found with that email." } });
    expect(countOps(fake, "insert")).toBe(0);
  });

  it("files a case against a candidate by email, audits it and redirects to the case page", async () => {
    fake.queue([{ id: "target-1" }], [{ id: "case-1" }]);
    expect(await run(form({}))).toBe("REDIRECT:/cases/case-1");

    expect(inserts()[0]).toMatchObject({
      source: "user",
      reportedByUserId: "user-1",
      targetType: "candidate",
      targetUserId: "target-1",
      targetOrgId: null,
      targetDomain: null,
      offerId: null,
      description: DESCRIPTION,
      status: "reported",
      selfReported: false,
    });
    expect(mocks.appendAuditEntry).toHaveBeenCalledWith(
      expect.objectContaining({
        actorUserId: "user-1",
        action: "case.reported",
        entityId: "case-1",
        payload: { targetType: "candidate", selfReported: false },
      }),
      fake.db,
    );
  });

  it("marks a staff report as self-reported only when an org owner or admin files it", async () => {
    mocks.getSessionContext.mockResolvedValueOnce(makeStaffSession());
    fake.queue([{ id: "staff-9" }], [{ id: "case-1" }]);
    await run(form({ targetType: "staff" }));
    expect(inserts()[0]).toMatchObject({ targetType: "staff", targetUserId: "staff-9", targetOrgId: "org-1", selfReported: true });

    fake = createFakeDb();
    mocks.getSessionContext.mockResolvedValueOnce(makeStaffSession({ membership: { role: "member" } }));
    fake.queue([{ id: "staff-9" }], [{ id: "case-1" }]);
    await run(form({ targetType: "staff" }));
    expect(inserts()[0]).toMatchObject({ targetOrgId: null, selfReported: false });

    fake = createFakeDb();
    fake.queue([{ id: "staff-9" }], [{ id: "case-1" }]);
    await run(form({ targetType: "staff" }));
    expect(inserts()[0]).toMatchObject({ targetOrgId: null, selfReported: false });
  });

  it("resolves an organization by its primary domain", async () => {
    fake.queue([], []);
    expect(await run(form({ targetType: "organization", targetIdentifier: "Nope.example" }))).toMatchObject({
      ok: false,
      error: { code: "NOT_FOUND", message: "No organization found for that domain." },
    });

    fake = createFakeDb();
    fake.queue([{ id: "org-7", primaryDomain: "evil.example" }], [{ id: "case-2" }]);
    await run(form({ targetType: "organization", targetIdentifier: "Evil.Example" }));
    expect(inserts()[0]).toMatchObject({ targetOrgId: "org-7", targetDomain: "evil.example", targetUserId: null });
  });

  it("reports a bare domain as lower-case without any lookup", async () => {
    fake.queue([{ id: "case-3" }]);
    await run(form({ targetType: "domain", targetIdentifier: "Fake-Jobs.Example" }));
    expect(inserts()[0]).toMatchObject({ targetType: "domain", targetDomain: "fake-jobs.example", targetOrgId: null });
    expect(countOps(fake, "select")).toBe(0);
  });

  it("links the offer by upper-cased code when it exists and ignores unknown codes", async () => {
    fake.queue([{ id: "target-1" }], [{ id: "offer-5" }], [{ id: "case-1" }]);
    await run(form({ offerCode: "op-2026-000005" }));
    expect(inserts()[0].offerId).toBe("offer-5");

    fake = createFakeDb();
    fake.queue([{ id: "target-1" }], [], [{ id: "case-1" }]);
    await run(form({ offerCode: "OP-NOPE" }));
    expect(inserts()[0].offerId).toBeNull();
  });

  it("stores at most three evidence files and adds each as strong evidence", async () => {
    mocks.storeEncryptedDocument
      .mockResolvedValueOnce({ ok: true, documentId: "d1" })
      .mockResolvedValueOnce({ ok: true, documentId: "d2" })
      .mockResolvedValueOnce({ ok: true, documentId: "d3" });
    const files = Array.from({ length: 5 }, (_, i) => new File([new Uint8Array([1, 2, i + 1])], `e${i}.pdf`));
    fake.queue([{ id: "target-1" }], [{ id: "case-1" }]);
    await run(form({}, [...files, new File([], "empty.pdf")]));

    expect(mocks.storeEncryptedDocument).toHaveBeenCalledTimes(3);
    expect(mocks.storeEncryptedDocument).toHaveBeenCalledWith(
      expect.objectContaining({ kind: "evidence", ownerUserId: "user-1", orgId: null }),
    );
    const evidence = inserts().filter((r) => "caseId" in r);
    expect(evidence.map((e) => e.documentId)).toEqual(["d1", "d2", "d3"]);
    expect(evidence[0]).toMatchObject({ caseId: "case-1", strength: "strong", addedBy: "user-1" });
  });

  it("creates no case when an evidence file fails validation", async () => {
    mocks.storeEncryptedDocument.mockResolvedValueOnce({ ok: false, message: "Unsupported file." });
    fake.queue([{ id: "target-1" }]);
    const res = await run(form({}, [new File([new Uint8Array([1])], "bad.exe")]));
    expect(res).toEqual({ ok: false, error: { code: "INVALID_FILE", message: "Unsupported file." } });
    expect(countOps(fake, "insert")).toBe(0);
  });
});
