import { beforeEach, describe, expect, it, vi } from "vitest";
import { RESPONSE_WINDOW_DAYS } from "@/lib/constants";
import { createFakeDb } from "@/tests/helpers/fake-db";
import { countOps, payloadsOf } from "@/tests/helpers/db-payloads";
import { makeSessionContext } from "@/tests/helpers/session-context";
import { decideAppealAction, decideCaseAction, freezeCaseTargetAction } from "./fraud-admin";

let fake = createFakeDb();
const mocks = vi.hoisted(() => ({
  requirePlatformAdmin: vi.fn(),
  appendAuditEntry: vi.fn(),
  revalidatePath: vi.fn(),
}));

vi.mock("@/server/db", () => ({ getDb: () => fake.db }));
vi.mock("@/server/auth/guards", () => ({ requirePlatformAdmin: mocks.requirePlatformAdmin }));
vi.mock("@/server/audit/append-audit-entry", () => ({ appendAuditEntry: mocks.appendAuditEntry }));
vi.mock("next/cache", () => ({ revalidatePath: mocks.revalidatePath }));

const DAY = 86_400_000;
const admin = makeSessionContext({ user: { id: "admin-1", kind: "platform_admin" } });

function form(fields: Record<string, string>): FormData {
  const data = new FormData();
  for (const [k, v] of Object.entries(fields)) data.set(k, v);
  return data;
}

const userCase = {
  id: "case-1",
  targetType: "candidate",
  targetUserId: "target-1",
  targetOrgId: null,
  targetDomain: null,
  status: "reported",
  decidedBy: null,
  fraudPeriodStart: null,
  fraudPeriodEnd: null,
};
const orgCase = { ...userCase, targetType: "organization", targetUserId: null, targetOrgId: "org-9", targetDomain: "evil.example" };
const strong = [{ strength: "strong" }];

beforeEach(() => {
  fake = createFakeDb();
  vi.clearAllMocks();
  mocks.requirePlatformAdmin.mockResolvedValue({ ok: true, data: admin });
});

describe("platform admin gate", () => {
  it("every admin action returns the guard's denial and touches nothing", async () => {
    const denied = { ok: false, error: { code: "FORBIDDEN", message: "Platform admin access is required." } };
    mocks.requirePlatformAdmin.mockResolvedValue(denied);
    expect(await freezeCaseTargetAction(form({ caseId: "case-1" }))).toBe(denied);
    expect(await decideCaseAction(null, form({ caseId: "case-1", decision: "warning", reason: "Proven fraud" }))).toBe(denied);
    expect(await decideAppealAction(form({ caseId: "case-1", appealDecision: "upheld" }))).toBe(denied);
    expect(fake.history).toHaveLength(0);
  });
});

describe("freezeCaseTargetAction", () => {
  it("rejects an unknown case", async () => {
    fake.queue([]);
    expect(await freezeCaseTargetAction(form({ caseId: "nope" }))).toMatchObject({ ok: false, error: { code: "NOT_FOUND" } });
  });

  it("opens the response window, freezes the user by id and phone hash, notifies and audits", async () => {
    fake.queue([userCase], [{ phoneHash: "ph-1" }]);
    expect(await freezeCaseTargetAction(form({ caseId: "case-1" }))).toEqual({ ok: true, data: null });

    const [caseUpdate] = payloadsOf(fake, "update") as Array<Record<string, unknown>>;
    expect(caseUpdate.status).toBe("awaiting_response");
    const due = ((caseUpdate.responseDueAt as Date).getTime() - Date.now()) / DAY;
    expect(Math.round(due)).toBe(RESPONSE_WINDOW_DAYS);

    const [sanction, note] = payloadsOf(fake, "insert") as Array<Record<string, unknown>>;
    expect(sanction).toMatchObject({ subjectType: "user", userId: "target-1", phoneHash: "ph-1", level: "freeze", caseId: "case-1" });
    expect(note).toMatchObject({ userId: "target-1", type: "case.opened", href: "/cases/case-1" });
    expect(mocks.appendAuditEntry).toHaveBeenCalledWith(
      expect.objectContaining({ action: "case.frozen", actorUserId: "admin-1", actorRole: "platform_admin" }),
      fake.db,
    );
    expect(mocks.revalidatePath).toHaveBeenCalledWith("/admin/cases/case-1");
  });

  it("freezes an organization or domain target without notifying a user", async () => {
    fake.queue([orgCase]);
    await freezeCaseTargetAction(form({ caseId: "case-1" }));
    expect(payloadsOf(fake, "insert")).toHaveLength(1);
    expect(payloadsOf(fake, "insert")[0]).toMatchObject({ subjectType: "organization", orgId: "org-9", phoneHash: null });

    fake = createFakeDb();
    fake.queue([{ ...orgCase, targetType: "domain", targetOrgId: null }]);
    await freezeCaseTargetAction(form({ caseId: "case-1" }));
    expect(payloadsOf(fake, "insert")[0]).toMatchObject({ subjectType: "domain", domain: "evil.example" });
  });

  it("tolerates a target user whose row has no phone hash", async () => {
    fake.queue([userCase], []);
    await freezeCaseTargetAction(form({ caseId: "case-1" }));
    expect(payloadsOf(fake, "insert")[0]).toMatchObject({ phoneHash: null });
  });
});

describe("decideCaseAction", () => {
  it("validates the decision before any lookup", async () => {
    expect(await decideCaseAction(null, form({ caseId: "case-1", decision: "execute", reason: "Because" }))).toMatchObject({
      ok: false,
      error: { code: "VALIDATION_ERROR" },
    });
    expect(fake.history).toHaveLength(0);
  });

  it("rejects an unknown case", async () => {
    fake.queue([]);
    expect(await decideCaseAction(null, form({ caseId: "nope", decision: "dismissed", reason: "No basis found" }))).toMatchObject({
      ok: false,
      error: { code: "NOT_FOUND" },
    });
  });

  it("never sanctions on weak evidence or without a written reason", async () => {
    fake.queue([userCase], [{ strength: "weak" }]);
    expect(await decideCaseAction(null, form({ caseId: "case-1", decision: "suspension", reason: "Looks suspicious" }))).toMatchObject({
      ok: false,
      error: { code: "EVIDENCE_RULE" },
    });
    fake.queue([userCase], strong);
    expect(await decideCaseAction(null, form({ caseId: "case-1", decision: "warning", reason: "hm" }))).toMatchObject({
      ok: false,
      error: { code: "EVIDENCE_RULE" },
    });
    expect(fake.db.transaction).not.toHaveBeenCalled();
  });

  it("dismisses without creating a sanction, lifting the freeze and notifying the target", async () => {
    fake.queue([userCase], [], [{ phoneHash: "ph" }]);
    const res = await decideCaseAction(null, form({ caseId: "case-1", decision: "dismissed", reason: "No basis found" }));
    expect(res).toEqual({ ok: true, data: { message: "Case decided: dismissed." } });

    const updates = payloadsOf(fake, "update") as Array<Record<string, unknown>>;
    expect(updates[0].liftedAt).toBeInstanceOf(Date);
    expect(updates[1]).toMatchObject({ status: "decided", decision: "dismissed", decisionReason: "No basis found", decidedBy: "admin-1" });
    const inserts = payloadsOf(fake, "insert") as Array<Record<string, unknown>>;
    expect(inserts).toHaveLength(1);
    expect(inserts[0]).toMatchObject({ userId: "target-1", type: "case.decided", title: "Case decision: dismissed" });
    expect(mocks.appendAuditEntry).toHaveBeenCalledWith(
      expect.objectContaining({ action: "case.decided", payload: { decision: "dismissed" } }),
      fake.db,
    );
    expect(mocks.revalidatePath).toHaveBeenCalledWith("/admin");
  });

  it("issues a time-boxed suspension with the clamped number of days", async () => {
    fake.queue([userCase], strong, [{ phoneHash: "ph-1" }]);
    await decideCaseAction(null, form({ caseId: "case-1", decision: "suspension", reason: "Proven fake offers", suspensionDays: "9999" }));
    const sanction = (payloadsOf(fake, "insert") as Array<Record<string, unknown>>)[0];
    expect(sanction).toMatchObject({ subjectType: "user", userId: "target-1", phoneHash: "ph-1", level: "suspension", reviewAt: null });
    const days = ((sanction.endsAt as Date).getTime() - (sanction.startsAt as Date).getTime()) / DAY;
    expect(Math.round(days)).toBe(365);
  });

  it("defaults the suspension to 30 days for missing or non-numeric input and at least 1 day", async () => {
    for (const [input, expected] of [[undefined, 30], ["abc", 30], ["0", 1]] as const) {
      fake = createFakeDb();
      fake.queue([userCase], strong, []);
      const fields: Record<string, string> = { caseId: "case-1", decision: "suspension", reason: "Proven fake offers" };
      if (input !== undefined) fields.suspensionDays = input;
      await decideCaseAction(null, form(fields));
      const sanction = (payloadsOf(fake, "insert") as Array<Record<string, unknown>>)[0];
      const days = ((sanction.endsAt as Date).getTime() - (sanction.startsAt as Date).getTime()) / DAY;
      expect(Math.round(days)).toBe(expected);
    }
  });

  it("blacklists with a one-year review date and no end", async () => {
    fake.queue([userCase], strong, []);
    await decideCaseAction(null, form({ caseId: "case-1", decision: "blacklist", reason: "Repeated fake offers" }));
    const sanction = (payloadsOf(fake, "insert") as Array<Record<string, unknown>>)[0];
    expect(sanction.endsAt).toBeNull();
    expect(Math.round(((sanction.reviewAt as Date).getTime() - Date.now()) / DAY)).toBe(365);
  });

  it("suspends an organization and sends its Verified offers from the fraud period back to Pending", async () => {
    fake.queue([orgCase], strong);
    await decideCaseAction(null, form({ caseId: "case-1", decision: "blacklist", reason: "Issued fake offers" }));

    const updates = payloadsOf(fake, "update") as Array<Record<string, unknown>>;
    expect(updates[2]).toEqual({ status: "suspended" });
    expect(updates[3]).toEqual({ verificationStatus: "Pending Verification", statusReason: "Issuer suspended" });
    const inserts = payloadsOf(fake, "insert") as Array<Record<string, unknown>>;
    expect(inserts).toHaveLength(1);
    expect(inserts[0]).toMatchObject({ subjectType: "organization", orgId: "org-9", level: "blacklist" });
  });

  it("uses the case's own fraud period when set, and leaves the org alone for a warning", async () => {
    fake.queue([{ ...orgCase, fraudPeriodStart: new Date("2026-01-01"), fraudPeriodEnd: new Date("2026-02-01") }], strong);
    await decideCaseAction(null, form({ caseId: "case-1", decision: "suspension", reason: "Issued fake offers" }));
    expect(countOps(fake, "update")).toBe(4);

    fake = createFakeDb();
    fake.queue([orgCase], strong);
    await decideCaseAction(null, form({ caseId: "case-1", decision: "warning", reason: "Issued fake offers" }));
    expect(payloadsOf(fake, "update")).toHaveLength(2);
    expect(payloadsOf(fake, "insert")[0]).toMatchObject({ level: "warning", endsAt: null });
  });
});

describe("decideAppealAction", () => {
  const appealed = { ...userCase, status: "appealed", decidedBy: "admin-2" };

  it("validates the appeal decision", async () => {
    expect(await decideAppealAction(form({ caseId: "case-1", appealDecision: "maybe" }))).toMatchObject({
      ok: false,
      error: { code: "VALIDATION_ERROR" },
    });
    expect(fake.history).toHaveLength(0);
  });

  it("only decides cases that were appealed", async () => {
    fake.queue([]);
    expect(await decideAppealAction(form({ caseId: "nope", appealDecision: "upheld" }))).toMatchObject({ ok: false, error: { code: "NOT_FOUND" } });
    fake.queue([{ ...appealed, status: "decided" }]);
    expect(await decideAppealAction(form({ caseId: "case-1", appealDecision: "upheld" }))).toMatchObject({ ok: false, error: { code: "NOT_FOUND" } });
  });

  it("requires a different admin when another platform admin exists, but not when this is the only one", async () => {
    fake.queue([{ ...appealed, decidedBy: "admin-1" }], [{ id: "admin-2" }]);
    expect(await decideAppealAction(form({ caseId: "case-1", appealDecision: "upheld" }))).toMatchObject({
      ok: false,
      error: { code: "DIFFERENT_ADMIN_REQUIRED" },
    });
    expect(fake.db.transaction).not.toHaveBeenCalled();

    fake.queue([{ ...appealed, decidedBy: "admin-1" }], []);
    expect(await decideAppealAction(form({ caseId: "case-1", appealDecision: "upheld" }))).toEqual({ ok: true, data: null });
  });

  it("upholds: closes the case and notifies the target without lifting sanctions", async () => {
    fake.queue([appealed], []);
    await decideAppealAction(form({ caseId: "case-1", appealDecision: "upheld" }));
    const updates = payloadsOf(fake, "update") as Array<Record<string, unknown>>;
    expect(updates).toHaveLength(1);
    expect(updates[0]).toMatchObject({ status: "closed", appealDecision: "upheld", appealDecidedBy: "admin-1" });
    expect(payloadsOf(fake, "insert")[0]).toMatchObject({ type: "case.appeal_decided", title: "Appeal upheld" });
    expect(mocks.appendAuditEntry).toHaveBeenCalledWith(
      expect.objectContaining({ action: "case.appeal_decided", payload: { appealDecision: "upheld" } }),
      fake.db,
    );
  });

  it("reinstates: lifts the case's sanctions and restores a suspended organization", async () => {
    fake.queue([{ ...orgCase, status: "appealed", decidedBy: "admin-2" }], []);
    await decideAppealAction(form({ caseId: "case-1", appealDecision: "reinstated" }));
    const updates = payloadsOf(fake, "update") as Array<Record<string, unknown>>;
    expect(updates[1].liftedAt).toBeInstanceOf(Date);
    expect(updates[2]).toEqual({ status: "verified" });
    expect(payloadsOf(fake, "insert")).toHaveLength(0);
  });

  it("reinstating a user case lifts sanctions without touching organizations", async () => {
    fake.queue([appealed], []);
    await decideAppealAction(form({ caseId: "case-1", appealDecision: "reinstated" }));
    expect(payloadsOf(fake, "update")).toHaveLength(2);
  });
});
