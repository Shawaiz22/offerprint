import { generateKeyPairSync } from "node:crypto";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { verifyOfferSignature } from "@/lib/crypto/offer-signature";
import { createFakeDb } from "@/tests/helpers/fake-db";
import { payloadsOf } from "@/tests/helpers/db-payloads";
import { makeStaffSession } from "@/tests/helpers/session-context";
import { decideVerificationRequestAction } from "./verification-decision";

let fake = createFakeDb();
const keys = generateKeyPairSync("ed25519");
const PRIVATE = keys.privateKey.export({ format: "der", type: "pkcs8" }).toString("base64");
const PUBLIC = keys.publicKey.export({ format: "der", type: "spki" }).toString("base64");
const mocks = vi.hoisted(() => ({
  requirePermission: vi.fn(),
  appendAuditEntry: vi.fn(),
  revalidatePath: vi.fn(),
}));

vi.mock("@/server/db", () => ({ getDb: () => fake.db }));
vi.mock("@/server/auth/guards", () => ({ requirePermission: mocks.requirePermission }));
vi.mock("@/server/audit/append-audit-entry", () => ({ appendAuditEntry: mocks.appendAuditEntry }));
vi.mock("next/cache", () => ({ revalidatePath: mocks.revalidatePath }));
vi.mock("@/lib/env", () => ({ getEnv: () => ({ OFFERPRINT_SIGNING_PRIVATE_KEY: PRIVATE }) }));

const vr = { id: "vr-1", offerId: "offer-1", submissionId: "sub-1", orgId: "org-1" };
const off = {
  id: "offer-1",
  code: "OP-2026-000009",
  candidateUserId: "cand-1",
  candidateName: "Asha Rao",
  role: "SDE",
  annualCtc: 1200000,
  annualFixed: 1000000,
  annualVariable: 200000,
  offerDate: "2026-11-01",
  joiningDate: null,
  expiresOn: null,
  offerStatus: "Offered",
};
const sub = { id: "sub-1", checks: [{ code: "DOMAIN_MISMATCH", strength: "strong", passed: false, detail: "d", evidenceIds: [] }] };

function form(fields: Record<string, string>): FormData {
  const data = new FormData();
  for (const [k, v] of Object.entries(fields)) data.set(k, v);
  return data;
}

describe("decideVerificationRequestAction", () => {
  beforeEach(() => {
    fake = createFakeDb();
    vi.clearAllMocks();
    mocks.requirePermission.mockResolvedValue({ ok: true, data: makeStaffSession() });
  });

  it("passes through a permission denial", async () => {
    const denied = { ok: false, error: { code: "FORBIDDEN", message: "no" } };
    mocks.requirePermission.mockResolvedValueOnce(denied);
    expect(await decideVerificationRequestAction(form({ requestId: "vr-1", decision: "confirmed" }))).toBe(denied);
    expect(mocks.requirePermission).toHaveBeenCalledWith("verify_offers");
    expect(fake.history).toHaveLength(0);
  });

  it("requires an active org and membership", async () => {
    mocks.requirePermission.mockResolvedValueOnce({
      ok: true,
      data: makeStaffSession({ membership: null, organization: null }),
    });
    expect(await decideVerificationRequestAction(form({ requestId: "vr-1", decision: "confirmed" }))).toMatchObject({
      ok: false,
      error: { code: "NO_ORG" },
    });
  });

  it("validates the decision and demands a reason for rejections", async () => {
    expect(await decideVerificationRequestAction(form({ requestId: "", decision: "confirmed" }))).toMatchObject({
      ok: false,
      error: { code: "VALIDATION_ERROR" },
    });
    expect(await decideVerificationRequestAction(form({ requestId: "vr-1", decision: "approved" }))).toMatchObject({
      ok: false,
      error: { code: "VALIDATION_ERROR" },
    });
    expect(await decideVerificationRequestAction(form({ requestId: "vr-1", decision: "rejected", reason: "no" }))).toMatchObject({
      ok: false,
      error: { code: "REASON_REQUIRED" },
    });
    expect(fake.history).toHaveLength(0);
  });

  it("only finds open requests that belong to the caller's org", async () => {
    fake.queue([]);
    expect(await decideVerificationRequestAction(form({ requestId: "vr-other", decision: "confirmed" }))).toMatchObject({
      ok: false,
      error: { code: "NOT_FOUND", message: "Open verification request not found." },
    });
    expect(fake.db.transaction).not.toHaveBeenCalled();
  });

  it("fails when the offer or submission row has disappeared", async () => {
    fake.queue([vr], [], [sub]);
    expect(await decideVerificationRequestAction(form({ requestId: "vr-1", decision: "confirmed" }))).toMatchObject({
      ok: false,
      error: { code: "NOT_FOUND", message: "Offer not found." },
    });
  });

  it("confirms: signs the offer as the org, marks fields verified, notifies and audits", async () => {
    fake.queue([vr], [off], [sub]);
    const res = await decideVerificationRequestAction(form({ requestId: "vr-1", decision: "confirmed" }));
    expect(res).toEqual({ ok: true, data: null });

    const updates = payloadsOf(fake, "update") as Array<Record<string, unknown>>;
    expect(updates[0]).toMatchObject({ status: "confirmed", decidedBy: "mem-1", decisionReason: null });
    expect(updates[1]).toMatchObject({
      orgId: "org-1",
      issuerNameAtIssue: "Nimbus Ledger",
      verificationStatus: "Verified",
      signedPayloadVersion: 1,
    });
    expect(
      verifyOfferSignature(
        {
          version: 1,
          code: off.code,
          orgId: "org-1",
          issuerDomain: "nimbusledger.example",
          candidateName: "Asha Rao",
          role: "SDE",
          annualCtc: 1200000,
          annualFixed: 1000000,
          annualVariable: 200000,
          offerDate: "2026-11-01",
          joiningDate: null,
          expiresOn: null,
        },
        updates[1].signature as string,
        PUBLIC,
      ),
    ).toBe(true);
    expect(Object.values((updates[2] as { fieldResults: Record<string, string> }).fieldResults).every((v) => v === "verified")).toBe(true);
    expect(payloadsOf(fake, "insert")[0]).toMatchObject({
      userId: "cand-1",
      type: "verification.confirmed",
      body: "SDE is now Verified.",
      href: "/submissions/sub-1",
    });
    expect(mocks.appendAuditEntry).toHaveBeenCalledWith(
      expect.objectContaining({
        action: "verification_request.confirmed",
        actorRole: "admin",
        payload: { orgId: "org-1", offerId: "offer-1" },
      }),
      fake.db,
    );
    expect(mocks.revalidatePath).toHaveBeenCalledWith("/hr/queue");
    expect(mocks.revalidatePath).toHaveBeenCalledWith("/submissions/sub-1");
  });

  it("rejects: adds a proven ISSUER_REJECTED check and lets code recompute the status", async () => {
    fake.queue([vr], [off], [sub]);
    await decideVerificationRequestAction(
      form({ requestId: "vr-1", decision: "rejected", reason: "We never issued this letter" }),
    );
    const updates = payloadsOf(fake, "update") as Array<Record<string, unknown>>;
    expect(updates[0]).toMatchObject({ status: "rejected", decisionReason: "We never issued this letter" });
    expect(updates[1]).toEqual({ verificationStatus: "Rejected", statusReason: "We never issued this letter" });
    const nextChecks = (updates[2] as { checks: Array<{ code: string; strength: string; passed: boolean; evidenceIds: string[] }> }).checks;
    expect(nextChecks).toHaveLength(2);
    expect(nextChecks[1]).toMatchObject({ code: "ISSUER_REJECTED", strength: "proven", passed: false, evidenceIds: ["vr-1"] });
    expect(payloadsOf(fake, "insert")[0]).toMatchObject({
      type: "verification.rejected",
      body: "Reason: We never issued this letter",
    });
  });

  it("rejection tolerates missing stored checks and a candidate without an account", async () => {
    fake.queue([vr], [{ ...off, candidateUserId: null }], [{ id: "sub-1", checks: null }]);
    await decideVerificationRequestAction(form({ requestId: "vr-1", decision: "rejected", reason: "Not ours" }));
    const updates = payloadsOf(fake, "update") as Array<Record<string, unknown>>;
    expect((updates[2] as { checks: unknown[] }).checks).toHaveLength(1);
    expect(payloadsOf(fake, "insert")).toHaveLength(0);
  });

  it("truncates a long reason to 300 characters", async () => {
    fake.queue([vr], [off], [sub]);
    await decideVerificationRequestAction(form({ requestId: "vr-1", decision: "rejected", reason: "x".repeat(500) }));
    expect(((payloadsOf(fake, "update") as Array<Record<string, unknown>>)[0].decisionReason as string).length).toBe(300);
  });
});
