import { beforeEach, describe, expect, it, vi } from "vitest";
import { chainArg, entriesOf } from "@/tests/helpers/db-history";
import { createFakeDb } from "@/tests/helpers/fake-db";
import type { AppDb } from "@/server/db";
import type { PendingSignupPayload } from "./pending-record";

const mockAudit = vi.fn();
let fake = createFakeDb();

vi.mock("@/server/audit/append-audit-entry", () => ({
  appendAuditEntry: (...a: unknown[]) => mockAudit(...a),
}));

import { registerOrganizationClaim, requestStaffAccess } from "./signup-outcomes";

const db = () => fake.db as unknown as AppDb;
const pending = (over: Partial<PendingSignupPayload> = {}): PendingSignupPayload => ({
  otpHash: "",
  attempts: 0,
  lastSentAt: 0,
  flow: "org",
  name: "Tara",
  email: "tara@nimbus.example",
  password: "x",
  phone: "1",
  designation: "Founder",
  orgType: "agency",
  orgDisplayName: "Nimbus Ledger",
  ...over,
});

beforeEach(() => {
  fake = createFakeDb();
  mockAudit.mockReset();
});

describe("requestStaffAccess", () => {
  it("points staff on an unregistered domain at company registration", async () => {
    fake.queue([], [{ value: "2" }]);
    const res = await requestStaffAccess(db(), { userId: "u1", domain: "nimbus.example" });
    expect(res).toMatchObject({
      ok: true,
      data: { showRegisterOrgLink: true, waitingVerificationCount: 2 },
    });
    expect(entriesOf(fake, "insert")).toHaveLength(0);
  });

  it("treats a missing count row as zero", async () => {
    fake.queue([], []);
    const res = await requestStaffAccess(db(), { userId: "u1", domain: "nimbus.example" });
    expect(res).toMatchObject({ data: { waitingVerificationCount: 0 } });
  });

  it("files a pending membership with no permissions for a verified org", async () => {
    fake.queue([{ id: "org-1", displayName: "Nimbus", status: "verified" }], [{ value: 0 }]);
    const res = await requestStaffAccess(db(), { userId: "u1", domain: "nimbus.example" });
    expect(res).toEqual({
      ok: true,
      data: {
        message: "Request sent to Nimbus's admin. You'll get access once approved.",
        redirectTo: "/login?verified=1",
        waitingVerificationCount: 0,
      },
    });
    expect(chainArg(entriesOf(fake, "insert")[0], "values")).toEqual({
      orgId: "org-1",
      userId: "u1",
      role: "member",
      permissions: [],
      status: "pending",
    });
  });

  it("tells staff the org is still being verified when it is not verified yet", async () => {
    fake.queue([{ id: "org-1", displayName: "Nimbus", status: "pending" }], [{ value: 1 }]);
    const res = await requestStaffAccess(db(), { userId: "u1", domain: "nimbus.example" });
    expect(res).toMatchObject({
      ok: true,
      data: { message: "Nimbus is still being verified. Your request reaches its admin once it's approved." },
    });
    expect(entriesOf(fake, "insert")).toHaveLength(1);
  });
});

describe("registerOrganizationClaim", () => {
  it("refuses to register an organization that is already verified", async () => {
    fake.queue([{ id: "org-1", displayName: "Nimbus", status: "verified" }]);
    const res = await registerOrganizationClaim(db(), { userId: "u1", domain: "nimbus.example", pending: pending() });
    expect(res).toEqual({
      ok: false,
      error: {
        code: "ORG_ALREADY_VERIFIED",
        message: "Nimbus is already on Offerprint. Ask your company admin to add you.",
      },
    });
    expect(entriesOf(fake, "insert")).toHaveLength(0);
  });

  it("creates the organization and a claim, then points the user at the claim", async () => {
    fake.queue([], [{ id: "org-new" }], [{ id: "claim-1" }]);
    const res = await registerOrganizationClaim(db(), { userId: "u1", domain: "nimbus.example", pending: pending() });
    expect(res).toEqual({
      ok: true,
      data: {
        message: "Account created. Log in to prove you can act for nimbus.example.",
        redirectTo: "/login?verified=1&next=/org/claim/claim-1",
      },
    });
    const inserts = entriesOf(fake, "insert");
    expect(chainArg(inserts[0], "values")).toEqual({
      type: "agency",
      displayName: "Nimbus Ledger",
      primaryDomain: "nimbus.example",
      status: "pending",
    });
    const claim = chainArg(inserts[1], "values") as Record<string, unknown>;
    expect(claim).toMatchObject({
      kind: "new_org",
      domain: "nimbus.example",
      orgId: "org-new",
      claimantUserId: "u1",
      status: "pending",
    });
    expect(claim.dnsToken).toMatch(/^[0-9a-f]{32}$/);
    expect(mockAudit).toHaveBeenCalledWith(
      expect.objectContaining({
        action: "org.claim_started",
        entityId: "claim-1",
        payload: { orgId: "org-new", kind: "new_org" },
      }),
    );
  });

  it("defaults the org type to company and the name to the domain", async () => {
    fake.queue([], [{ id: "org-new" }], [{ id: "claim-1" }]);
    await registerOrganizationClaim(db(), {
      userId: "u1",
      domain: "nimbus.example",
      pending: pending({ orgType: null, orgDisplayName: null }),
    });
    expect(chainArg(entriesOf(fake, "insert")[0], "values")).toMatchObject({
      type: "company",
      displayName: "nimbus.example",
    });
  });

  it("reuses an existing unverified organization for the claim", async () => {
    fake.queue([{ id: "org-9", displayName: "Nimbus", status: "pending" }], [{ id: "claim-2" }]);
    const res = await registerOrganizationClaim(db(), { userId: "u1", domain: "nimbus.example", pending: pending() });
    expect(res.ok).toBe(true);
    const inserts = entriesOf(fake, "insert");
    expect(inserts).toHaveLength(1);
    expect(chainArg(inserts[0], "values")).toMatchObject({ orgId: "org-9", kind: "new_org" });
  });
});
