import { beforeEach, describe, expect, it, vi } from "vitest";
import { chainArg, entriesOf } from "@/tests/helpers/db-history";
import { createFakeDb } from "@/tests/helpers/fake-db";
import { makeForm, makeSession } from "@/tests/helpers/session-fixtures";

const mockRequirePermission = vi.fn();
const mockRequirePlatformAdmin = vi.fn();
const mockAudit = vi.fn();
const mockRevalidate = vi.fn();
const mockStore = vi.fn();
let fake = createFakeDb();

vi.mock("next/cache", () => ({ revalidatePath: (p: string) => mockRevalidate(p) }));
vi.mock("@/server/auth/guards", () => ({
  requirePermission: (...a: unknown[]) => mockRequirePermission(...a),
  requirePlatformAdmin: () => mockRequirePlatformAdmin(),
}));
vi.mock("@/server/db", () => ({ getDb: () => fake.db }));
vi.mock("@/server/audit/append-audit-entry", () => ({
  appendAuditEntry: (...a: unknown[]) => mockAudit(...a),
}));
vi.mock("@/server/documents/store", () => ({
  storeEncryptedDocument: (...a: unknown[]) => mockStore(...a),
}));

import {
  cancelOrgChangeAction,
  decideOrgChangeAction,
  requestOrgChangeAction,
  updateOrgFreeFieldsAction,
} from "./settings";

const denied = { ok: false, error: { code: "FORBIDDEN", message: "no" } };
const admin = { ok: true, data: makeSession({ user: { id: "admin-1", kind: "platform_admin" } }) };

function pdf(name = "proof.pdf"): File {
  return new File([new Uint8Array([1, 2, 3])], name, { type: "application/pdf" });
}

beforeEach(() => {
  fake = createFakeDb();
  mockRequirePermission.mockReset().mockResolvedValue({ ok: true, data: makeSession() });
  mockRequirePlatformAdmin.mockReset();
  mockAudit.mockReset();
  mockRevalidate.mockReset();
  mockStore.mockReset();
});

describe("updateOrgFreeFieldsAction", () => {
  const valid = {
    displayName: "Nimbus Ledger",
    address: "12 MG Road",
    phone: "",
    description: "  Payments  ",
    undoWindowMinutes: "15",
  };

  it("denies callers without manage_org and does nothing", async () => {
    mockRequirePermission.mockResolvedValue(denied);
    const res = await updateOrgFreeFieldsAction(null, makeForm(valid));
    expect(res).toEqual(denied);
    expect(mockRequirePermission).toHaveBeenCalledWith("manage_org");
    expect(fake.history).toHaveLength(0);
  });

  it("returns NO_ORG without an organization", async () => {
    mockRequirePermission.mockResolvedValue({ ok: true, data: makeSession({ organization: null }) });
    const res = await updateOrgFreeFieldsAction(null, makeForm(valid));
    expect(res).toMatchObject({ ok: false, error: { code: "NO_ORG" } });
  });

  it.each([
    ["short name", { displayName: "A" }],
    ["undo window too large", { undoWindowMinutes: "100000" }],
    ["undo window not a number", { undoWindowMinutes: "soon" }],
  ])("rejects invalid input: %s", async (_name, patch) => {
    const res = await updateOrgFreeFieldsAction(null, makeForm({ ...valid, ...patch }));
    expect(res).toMatchObject({ ok: false, error: { code: "VALIDATION_ERROR" } });
    expect(fake.history).toHaveLength(0);
  });

  it("saves trimmed fields, storing blanks as null, then audits and revalidates", async () => {
    const res = await updateOrgFreeFieldsAction(null, makeForm(valid));
    expect(res).toEqual({ ok: true, data: { message: "Organization settings saved." } });
    expect(chainArg(entriesOf(fake, "update")[0], "set")).toEqual({
      displayName: "Nimbus Ledger",
      address: "12 MG Road",
      phone: null,
      description: "Payments",
      undoWindowMinutes: 15,
    });
    expect(mockAudit).toHaveBeenCalledWith(
      expect.objectContaining({
        action: "org.settings_updated",
        entityId: "org-1",
        payload: { undoWindowMinutes: 15 },
      }),
    );
    expect(mockRevalidate).toHaveBeenCalledWith("/org/settings");
  });

  it("treats missing optional text fields as empty", async () => {
    const res = await updateOrgFreeFieldsAction(
      null,
      makeForm({ displayName: "Nimbus", undoWindowMinutes: "10" }),
    );
    expect(res.ok).toBe(true);
    expect(chainArg(entriesOf(fake, "update")[0], "set")).toMatchObject({
      address: null,
      phone: null,
      description: null,
    });
  });
});

describe("requestOrgChangeAction", () => {
  const valid = { field: "legal_name", newValue: "Nimbus Ledger Pvt Ltd", reason: "Company renamed" };

  it("denies callers without manage_org", async () => {
    mockRequirePermission.mockResolvedValue(denied);
    expect(await requestOrgChangeAction(null, makeForm({ ...valid, proofFile: pdf() }))).toEqual(denied);
    expect(mockStore).not.toHaveBeenCalled();
  });

  it("returns NO_ORG without an organization", async () => {
    mockRequirePermission.mockResolvedValue({ ok: true, data: makeSession({ organization: null }) });
    expect(await requestOrgChangeAction(null, makeForm(valid))).toMatchObject({
      error: { code: "NO_ORG" },
    });
  });

  it("explains a too-short reason", async () => {
    const res = await requestOrgChangeAction(null, makeForm({ ...valid, reason: "x", proofFile: pdf() }));
    expect(res).toEqual({
      ok: false,
      error: { code: "VALIDATION_ERROR", message: "Explain why this change is needed." },
    });
  });

  it("rejects an unknown field", async () => {
    const res = await requestOrgChangeAction(null, makeForm({ ...valid, field: "status", proofFile: pdf() }));
    expect(res).toMatchObject({ ok: false, error: { code: "VALIDATION_ERROR" } });
  });

  it("requires a non-empty proof file", async () => {
    for (const form of [makeForm(valid), makeForm({ ...valid, proofFile: new File([], "e.pdf") })]) {
      expect(await requestOrgChangeAction(null, form)).toMatchObject({
        ok: false,
        error: { code: "MISSING_PROOF" },
      });
    }
    expect(mockStore).not.toHaveBeenCalled();
  });

  it("surfaces a rejected file without creating a request", async () => {
    mockStore.mockResolvedValue({ ok: false, message: "File type not allowed." });
    const res = await requestOrgChangeAction(null, makeForm({ ...valid, proofFile: pdf() }));
    expect(res).toEqual({ ok: false, error: { code: "INVALID_FILE", message: "File type not allowed." } });
    expect(entriesOf(fake, "insert")).toHaveLength(0);
  });

  it.each([
    ["legal_name", { legalName: "Old Name" }, "Old Name"],
    ["registration_id", { registrationId: "REG1" }, "REG1"],
    ["primary_domain", { primaryDomain: "old.example" }, "old.example"],
    ["extra_domain", { legalName: "ignored" }, ""],
  ])("records the current %s as the old value", async (field, orgRow, expectedOld) => {
    mockStore.mockResolvedValue({ ok: true, documentId: "doc-1" });
    fake.queue([orgRow], [{ id: "req-1" }]);
    const res = await requestOrgChangeAction(null, makeForm({ ...valid, field, proofFile: pdf() }));
    expect(res).toEqual({
      ok: true,
      data: { message: "Change request submitted. Existing values stay active until approved." },
    });
    expect(mockStore).toHaveBeenCalledWith(
      expect.objectContaining({ kind: "change_proof", ownerUserId: "user-1", orgId: "org-1" }),
    );
    expect(chainArg(entriesOf(fake, "insert")[0], "values")).toMatchObject({
      orgId: "org-1",
      field,
      oldValue: expectedOld,
      newValue: "Nimbus Ledger Pvt Ltd",
      proofDocumentId: "doc-1",
      status: "pending",
      requestedBy: "user-1",
    });
    expect(mockAudit).toHaveBeenCalledWith(
      expect.objectContaining({ action: "org.change_requested", entityId: "req-1", payload: { orgId: "org-1", field } }),
    );
    expect(mockRevalidate).toHaveBeenCalledWith("/org/settings");
  });

  it("uses an empty old value when the organization row is missing", async () => {
    mockStore.mockResolvedValue({ ok: true, documentId: "doc-1" });
    fake.queue([], [{ id: "req-2" }]);
    await requestOrgChangeAction(null, makeForm({ ...valid, proofFile: pdf() }));
    expect(chainArg(entriesOf(fake, "insert")[0], "values")).toMatchObject({ oldValue: "" });
  });

  it("falls back to the registration and domain empty values when unset", async () => {
    mockStore.mockResolvedValue({ ok: true, documentId: "doc-1" });
    for (const field of ["registration_id", "primary_domain"]) {
      fake.queue([{}], [{ id: "r" }]);
      await requestOrgChangeAction(null, makeForm({ ...valid, field, proofFile: pdf() }));
    }
    expect(chainArg(entriesOf(fake, "insert")[0], "values")).toMatchObject({ oldValue: "" });
    expect(chainArg(entriesOf(fake, "insert")[1], "values")).toMatchObject({ oldValue: "" });
  });
});

describe("cancelOrgChangeAction", () => {
  it("denies callers without manage_org", async () => {
    mockRequirePermission.mockResolvedValue(denied);
    expect(await cancelOrgChangeAction(makeForm({ requestId: "r1" }))).toEqual(denied);
    expect(fake.history).toHaveLength(0);
  });

  it("returns NO_ORG without an organization", async () => {
    mockRequirePermission.mockResolvedValue({ ok: true, data: makeSession({ organization: null }) });
    expect(await cancelOrgChangeAction(makeForm({ requestId: "r1" }))).toMatchObject({
      error: { code: "NO_ORG" },
    });
  });

  it("cancels an open request scoped to the caller's org and revalidates", async () => {
    const res = await cancelOrgChangeAction(makeForm({ requestId: "r1" }));
    expect(res).toEqual({ ok: true, data: null });
    expect(chainArg(entriesOf(fake, "update")[0], "set")).toEqual({ status: "cancelled" });
    expect(entriesOf(fake, "update")[0]?.calls.some((c) => c.method === "where")).toBe(true);
    expect(mockRevalidate).toHaveBeenCalledWith("/org/settings");
  });
});

describe("decideOrgChangeAction", () => {
  const pending = (field: string) => ({
    id: "req-1",
    orgId: "org-1",
    field,
    newValue: "New.Example",
    requestedBy: "user-7",
    status: "pending",
  });

  it("denies non platform admins", async () => {
    mockRequirePlatformAdmin.mockResolvedValue(denied);
    expect(await decideOrgChangeAction(makeForm({ requestId: "r", decision: "approved" }))).toEqual(denied);
    expect(fake.history).toHaveLength(0);
  });

  it("rejects invalid input", async () => {
    mockRequirePlatformAdmin.mockResolvedValue(admin);
    for (const form of [makeForm({ decision: "approved" }), makeForm({ requestId: "r", decision: "maybe" })]) {
      expect(await decideOrgChangeAction(form)).toEqual({
        ok: false,
        error: { code: "VALIDATION_ERROR", message: "Invalid decision." },
      });
    }
    expect(fake.history).toHaveLength(0);
  });

  it("returns NOT_FOUND for missing or already-decided requests", async () => {
    mockRequirePlatformAdmin.mockResolvedValue(admin);
    fake.queue([], [{ ...pending("legal_name"), status: "approved" }]);
    for (let i = 0; i < 2; i += 1) {
      expect(await decideOrgChangeAction(makeForm({ requestId: "req-1", decision: "approved" }))).toMatchObject({
        ok: false,
        error: { code: "NOT_FOUND" },
      });
    }
    expect(fake.db.transaction).not.toHaveBeenCalled();
  });

  it.each([
    ["legal_name", { legalName: "New.Example" }],
    ["registration_id", { registrationId: "New.Example" }],
    ["primary_domain", { primaryDomain: "new.example" }],
  ])("applies an approved %s change to the organization", async (field, expectedSet) => {
    mockRequirePlatformAdmin.mockResolvedValue(admin);
    fake.queue([pending(field)]);
    const res = await decideOrgChangeAction(
      makeForm({ requestId: "req-1", decision: "approved", reason: " Verified " }),
    );
    expect(res).toEqual({ ok: true, data: null });
    const updates = entriesOf(fake, "update");
    expect(chainArg(updates[0], "set")).toMatchObject({
      status: "approved",
      reviewerId: "admin-1",
      decisionReason: "Verified",
    });
    expect(chainArg(updates[1], "set")).toEqual(expectedSet);
    expect(chainArg(entriesOf(fake, "insert")[0], "values")).toMatchObject({
      userId: "user-7",
      type: "org.change_approved",
      body: "Verified",
    });
    expect(mockAudit).toHaveBeenCalledWith(
      expect.objectContaining({
        actorRole: "platform_admin",
        action: "org.field_changed",
        payload: { orgId: "org-1", field, decision: "approved" },
      }),
      fake.db,
    );
    expect(mockRevalidate).toHaveBeenCalledWith("/admin");
  });

  it("adds an approved extra domain as a verified domain in lowercase", async () => {
    mockRequirePlatformAdmin.mockResolvedValue(admin);
    fake.queue([pending("extra_domain")]);
    await decideOrgChangeAction(makeForm({ requestId: "req-1", decision: "approved" }));
    expect(entriesOf(fake, "update")).toHaveLength(1);
    const inserts = entriesOf(fake, "insert");
    expect(chainArg(inserts[0], "values")).toMatchObject({
      orgId: "org-1",
      domain: "new.example",
      verifiedVia: "admin_review",
    });
    expect(chainArg(inserts[1], "values")).toMatchObject({
      body: "extra_domain change was approved.",
    });
  });

  it("rejects without changing the organization and notifies the requester", async () => {
    mockRequirePlatformAdmin.mockResolvedValue(admin);
    fake.queue([{ ...pending("legal_name"), status: "needs_info" }]);
    const res = await decideOrgChangeAction(
      makeForm({ requestId: "req-1", decision: "rejected", reason: "Proof unclear" }),
    );
    expect(res).toEqual({ ok: true, data: null });
    expect(entriesOf(fake, "update")).toHaveLength(1);
    expect(chainArg(entriesOf(fake, "update")[0], "set")).toMatchObject({
      status: "rejected",
      decisionReason: "Proof unclear",
    });
    expect(chainArg(entriesOf(fake, "insert")[0], "values")).toMatchObject({
      type: "org.change_rejected",
      title: "Organization change request rejected",
    });
  });
});
