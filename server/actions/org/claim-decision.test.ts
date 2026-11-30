import { beforeEach, describe, expect, it, vi } from "vitest";
import { chainArg, entriesOf } from "@/tests/helpers/db-history";
import { createFakeDb } from "@/tests/helpers/fake-db";
import { makeForm, makeSession } from "@/tests/helpers/session-fixtures";

const mockRequirePlatformAdmin = vi.fn();
const mockAudit = vi.fn();
const mockRevalidate = vi.fn();
const mockSendEmail = vi.fn();
let fake = createFakeDb();

vi.mock("next/cache", () => ({ revalidatePath: (p: string) => mockRevalidate(p) }));
vi.mock("@/server/auth/guards", () => ({ requirePlatformAdmin: () => mockRequirePlatformAdmin() }));
vi.mock("@/server/db", () => ({ getDb: () => fake.db }));
vi.mock("@/server/audit/append-audit-entry", () => ({
  appendAuditEntry: (...a: unknown[]) => mockAudit(...a),
}));
vi.mock("@/server/email/mailer", () => ({ sendEmail: (...a: unknown[]) => mockSendEmail(...a) }));

import { decideClaimAction } from "./claim-decision";

const CLAIM_ID = "11111111-1111-4111-8111-111111111111";
const admin = { ok: true, data: makeSession({ user: { id: "admin-1", kind: "platform_admin" } }) };
const claim = (over: Record<string, unknown> = {}) => ({
  id: CLAIM_ID,
  kind: "new_org",
  domain: "nimbus.example",
  orgId: "org-1",
  claimantUserId: "user-7",
  status: "submitted",
  ...over,
});
const org = (over: Record<string, unknown> = {}) => ({
  id: "org-1",
  type: "company",
  displayName: "Nimbus",
  dnsVerifiedAt: null,
  ...over,
});

/** Queues the awaited queries of an approval in order: claim, org, transaction steps, claimant email. */
function queueApproval(opts: {
  claim?: Record<string, unknown>;
  org?: Record<string, unknown>;
  existingMembership?: unknown[];
  claimant?: unknown[];
}) {
  const claimRow = claim(opts.claim);
  const newOrgSteps = [[], [], []];
  const takeoverSteps = [[]];
  const steps = claimRow.kind === "new_org" ? newOrgSteps : takeoverSteps;
  fake.queue(
    [claimRow],
    [org(opts.org)],
    ...steps,
    opts.existingMembership ?? [],
    [],
    [],
    [],
    [],
    opts.claimant ?? [],
  );
}

beforeEach(() => {
  fake = createFakeDb();
  mockRequirePlatformAdmin.mockReset().mockResolvedValue(admin);
  mockAudit.mockReset();
  mockRevalidate.mockReset();
  mockSendEmail.mockReset().mockResolvedValue(undefined);
});

describe("decideClaimAction: guards and validation", () => {
  it("denies non platform admins before reading input", async () => {
    const denied = { ok: false, error: { code: "FORBIDDEN", message: "no" } };
    mockRequirePlatformAdmin.mockResolvedValue(denied);
    expect(await decideClaimAction(null, makeForm({ claimId: CLAIM_ID, decision: "approved" }))).toEqual(denied);
    expect(fake.history).toHaveLength(0);
  });

  it.each([
    ["bad id", { claimId: "nope", decision: "approved" }],
    ["bad decision", { claimId: CLAIM_ID, decision: "maybe" }],
    ["reason too long", { claimId: CLAIM_ID, decision: "rejected", reason: "x".repeat(501) }],
  ])("rejects %s", async (_n, entries) => {
    expect(await decideClaimAction(null, makeForm(entries))).toEqual({
      ok: false,
      error: { code: "VALIDATION_ERROR", message: "Invalid claim decision." },
    });
    expect(fake.history).toHaveLength(0);
  });

  it.each(["rejected", "needs_info"])("requires a reason for %s", async (decision) => {
    expect(await decideClaimAction(null, makeForm({ claimId: CLAIM_ID, decision }))).toEqual({
      ok: false,
      error: {
        code: "REASON_REQUIRED",
        message: "Enter a reason when rejecting or asking for more info.",
        field: "reason",
      },
    });
    expect(fake.history).toHaveLength(0);
  });

  it("returns NOT_FOUND for an unknown claim", async () => {
    fake.queue([]);
    expect(await decideClaimAction(null, makeForm({ claimId: CLAIM_ID, decision: "approved" }))).toMatchObject({
      error: { code: "NOT_FOUND", message: "Claim not found." },
    });
  });

  it.each(["approved", "rejected", "expired"])("refuses a claim already %s", async (status) => {
    fake.queue([claim({ status })]);
    expect(await decideClaimAction(null, makeForm({ claimId: CLAIM_ID, decision: "approved" }))).toEqual({
      ok: false,
      error: { code: "ALREADY_DECIDED", message: "Claim is already closed." },
    });
    expect(fake.db.transaction).not.toHaveBeenCalled();
  });

  it("returns NOT_FOUND when the claim's organization is missing", async () => {
    fake.queue([claim()], []);
    expect(await decideClaimAction(null, makeForm({ claimId: CLAIM_ID, decision: "approved" }))).toMatchObject({
      error: { code: "NOT_FOUND", message: "Organization not found." },
    });
  });
});

describe("decideClaimAction: approval", () => {
  const approve = () =>
    decideClaimAction(null, makeForm({ claimId: CLAIM_ID, decision: "approved", reason: "Looks right" }));

  it("verifies a new org, adds the domain, makes the claimant owner and notifies", async () => {
    queueApproval({ org: { dnsVerifiedAt: new Date() }, claimant: [{ email: "tara@nimbus.io" }] });
    const res = await approve();
    expect(res).toEqual({ ok: true, data: { message: "Claim approved." } });
    expect(fake.db.transaction).toHaveBeenCalledTimes(1);

    const updates = entriesOf(fake, "update");
    expect(chainArg(updates[0], "set")).toMatchObject({ status: "verified" });
    expect(chainArg(updates[1], "set")).toEqual({ orgId: "org-1" });
    const inserts = entriesOf(fake, "insert");
    expect(chainArg(inserts[0], "values")).toMatchObject({
      orgId: "org-1",
      domain: "nimbus.example",
      verifiedVia: "dns_txt",
    });
    expect(chainArg(inserts[1], "values")).toMatchObject({
      orgId: "org-1",
      userId: "user-7",
      role: "owner",
      status: "active",
      approvedBy: "admin-1",
    });
    expect(chainArg(inserts[2], "values")).toMatchObject({
      userId: "user-7",
      type: "org.verified",
      title: "Nimbus is now verified",
    });
    expect(chainArg(updates[2], "set")).toMatchObject({ status: "approved", decisionReason: "Looks right" });
    expect(chainArg(updates[3], "set")).toMatchObject({
      status: "rejected",
      decisionReason: "Another claim for this domain was approved first.",
    });
    expect(mockAudit).toHaveBeenCalledWith(
      expect.objectContaining({
        actorRole: "platform_admin",
        action: "org.claim_approved",
        payload: { orgId: "org-1", kind: "new_org" },
      }),
      fake.db,
    );
    expect(mockSendEmail).toHaveBeenCalledWith(
      expect.objectContaining({ to: "tara@nimbus.io", subject: "Nimbus is verified on Offerprint" }),
    );
    expect(mockRevalidate).toHaveBeenCalledWith("/admin");
  });

  it("marks the domain admin-reviewed when DNS was not verified", async () => {
    queueApproval({});
    await approve();
    expect(chainArg(entriesOf(fake, "insert")[0], "values")).toMatchObject({ verifiedVia: "admin_review" });
  });

  it("upgrades an existing membership instead of inserting a new one", async () => {
    queueApproval({ existingMembership: [{ id: "m-1" }] });
    await approve();
    const memberUpdate = entriesOf(fake, "update").find((e) =>
      (chainArg(e, "set") as { role?: string })?.role === "owner",
    );
    expect(chainArg(memberUpdate, "set")).toMatchObject({
      role: "owner",
      status: "active",
      approvedBy: "admin-1",
      endedAt: null,
    });
    expect(entriesOf(fake, "insert").some((e) => (chainArg(e, "values") as { role?: string })?.role === "owner")).toBe(
      false,
    );
  });

  it("removes current owners on a takeover and leaves the organization status alone", async () => {
    queueApproval({ claim: { kind: "takeover" } });
    await approve();
    const updates = entriesOf(fake, "update");
    expect(chainArg(updates[0], "set")).toMatchObject({ status: "removed" });
    expect(entriesOf(fake, "insert").some((e) => (chainArg(e, "values") as { domain?: string })?.domain)).toBe(false);
    expect(mockAudit).toHaveBeenCalledWith(
      expect.objectContaining({ payload: { orgId: "org-1", kind: "takeover" } }),
      fake.db,
    );
  });

  it("stores a null decision reason when none was given", async () => {
    queueApproval({});
    await decideClaimAction(null, makeForm({ claimId: CLAIM_ID, decision: "approved" }));
    const approved = entriesOf(fake, "update").find(
      (e) => (chainArg(e, "set") as { status?: string })?.status === "approved",
    );
    expect(chainArg(approved, "set")).toMatchObject({ decisionReason: null });
  });

  it.each([
    ["no claimant row", []],
    ["a reserved .example address", [{ email: "tara@demo.example" }]],
  ])("skips the approval email for %s", async (_n, claimant) => {
    queueApproval({ claimant });
    await approve();
    expect(mockSendEmail).not.toHaveBeenCalled();
  });

  it("still succeeds when the approval email fails", async () => {
    queueApproval({ claimant: [{ email: "tara@nimbus.io" }] });
    mockSendEmail.mockRejectedValue(new Error("smtp down"));
    expect(await approve()).toEqual({ ok: true, data: { message: "Claim approved." } });
    expect(mockSendEmail).toHaveBeenCalled();
  });
});

describe("decideClaimAction: rejection and more info", () => {
  it("rejects a new-org claim: claim, org status, notification, audit", async () => {
    fake.queue([claim()], [org()]);
    const res = await decideClaimAction(
      null,
      makeForm({ claimId: CLAIM_ID, decision: "rejected", reason: "Not authorised" }),
    );
    expect(res).toEqual({ ok: true, data: { message: "Claim rejected." } });
    const updates = entriesOf(fake, "update");
    expect(chainArg(updates[0], "set")).toMatchObject({
      status: "rejected",
      reviewerId: "admin-1",
      decisionReason: "Not authorised",
    });
    expect((chainArg(updates[0], "set") as { decidedAt: unknown }).decidedAt).toBeInstanceOf(Date);
    expect(chainArg(updates[1], "set")).toEqual({ status: "rejected" });
    expect(chainArg(entriesOf(fake, "insert")[0], "values")).toMatchObject({
      type: "org.claim_rejected",
      title: "Claim rejected for Nimbus",
      body: "Not authorised",
      href: `/org/claim/${CLAIM_ID}`,
    });
    expect(mockAudit).toHaveBeenCalledWith(
      expect.objectContaining({ action: "org.claim_rejected", payload: { orgId: "org-1" } }),
    );
    expect(fake.db.transaction).not.toHaveBeenCalled();
    expect(mockRevalidate).toHaveBeenCalledWith("/admin");
  });

  it("asks for more info on a takeover without changing the org status", async () => {
    fake.queue([claim({ kind: "takeover" })], [org()]);
    const res = await decideClaimAction(
      null,
      makeForm({ claimId: CLAIM_ID, decision: "needs_info", reason: "Upload the letter" }),
    );
    expect(res).toEqual({ ok: true, data: { message: "Requested more information." } });
    const updates = entriesOf(fake, "update");
    expect(updates).toHaveLength(1);
    expect(chainArg(updates[0], "set")).toMatchObject({ status: "needs_info", decidedAt: null });
    expect(chainArg(entriesOf(fake, "insert")[0], "values")).toMatchObject({
      type: "org.claim_needs_info",
      title: "More information needed for Nimbus",
    });
  });

  it("marks a new org as needs_info", async () => {
    fake.queue([claim()], [org()]);
    await decideClaimAction(null, makeForm({ claimId: CLAIM_ID, decision: "needs_info", reason: "More" }));
    expect(chainArg(entriesOf(fake, "update")[1], "set")).toEqual({ status: "needs_info" });
  });
});
