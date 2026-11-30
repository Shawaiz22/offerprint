import { beforeEach, describe, expect, it, vi } from "vitest";
import { chainArg, entriesOf } from "@/tests/helpers/db-history";
import { createFakeDb } from "@/tests/helpers/fake-db";
import { makeForm, makeSession } from "@/tests/helpers/session-fixtures";

const mockGetSessionContext = vi.fn();
const mockAudit = vi.fn();
const mockRevalidate = vi.fn();
const mockStore = vi.fn();
const mockCheckDns = vi.fn();
let fake = createFakeDb();

vi.mock("next/cache", () => ({ revalidatePath: (p: string) => mockRevalidate(p) }));
vi.mock("next/navigation", () => ({
  redirect: (url: string) => {
    throw new Error(`REDIRECT:${url}`);
  },
}));
vi.mock("@/server/auth/guards", () => ({ getSessionContext: () => mockGetSessionContext() }));
vi.mock("@/server/db", () => ({ getDb: () => fake.db }));
vi.mock("@/server/audit/append-audit-entry", () => ({
  appendAuditEntry: (...a: unknown[]) => mockAudit(...a),
}));
vi.mock("@/server/documents/store", () => ({
  storeEncryptedDocument: (...a: unknown[]) => mockStore(...a),
}));
vi.mock("@/server/domains/check-mx", () => ({
  checkOfferprintDnsTxt: (...a: unknown[]) => mockCheckDns(...a),
}));

import { startTakeoverClaimAction, submitClaimProofAction } from "./claim-proof";

const CLAIM_ID = "11111111-1111-4111-8111-111111111111";
const openClaim = {
  id: CLAIM_ID,
  orgId: "org-1",
  domain: "nimbus.example",
  dnsToken: "tok123",
  status: "pending",
  authorizationDocumentId: "doc-old",
};
const baseEntries = {
  claimId: CLAIM_ID,
  mode: "dns",
  legalName: "Nimbus Ledger Pvt Ltd",
  registrationKind: "cin",
  registrationId: "U12345MH2020PTC123456",
  address: "12 MG Road, Mumbai",
  website: "https://www.nimbus.example",
};
const letter = () => new File([new Uint8Array([1])], "auth.pdf", { type: "application/pdf" });

beforeEach(() => {
  fake = createFakeDb();
  mockGetSessionContext.mockReset().mockResolvedValue(makeSession());
  mockAudit.mockReset();
  mockRevalidate.mockReset();
  mockStore.mockReset();
  mockCheckDns.mockReset();
});

describe("submitClaimProofAction", () => {
  it("requires a session", async () => {
    mockGetSessionContext.mockResolvedValue(null);
    expect(await submitClaimProofAction(null, makeForm(baseEntries))).toEqual({
      ok: false,
      error: { code: "UNAUTHENTICATED", message: "Log in to continue." },
    });
    expect(fake.history).toHaveLength(0);
  });

  it("reports the first validation problem with its field", async () => {
    const res = await submitClaimProofAction(null, makeForm({ ...baseEntries, legalName: "A" }));
    expect(res).toEqual({
      ok: false,
      error: { code: "VALIDATION_ERROR", message: "Enter the legal name.", field: "legalName" },
    });
    expect(fake.history).toHaveLength(0);
  });

  it("rejects an invalid website URL", async () => {
    const res = await submitClaimProofAction(null, makeForm({ ...baseEntries, website: "nimbus" }));
    expect(res).toMatchObject({ error: { field: "website", message: "Enter a valid website URL (https://...)." } });
  });

  it("does not reveal claims that belong to other users", async () => {
    fake.queue([]);
    expect(await submitClaimProofAction(null, makeForm(baseEntries))).toEqual({
      ok: false,
      error: { code: "NOT_FOUND", message: "Claim not found." },
    });
    expect(entriesOf(fake, "update")).toHaveLength(0);
  });

  it.each(["approved", "rejected", "expired"])("refuses a %s claim", async (status) => {
    fake.queue([{ ...openClaim, status }]);
    expect(await submitClaimProofAction(null, makeForm(baseEntries))).toMatchObject({
      error: { code: "CLAIM_CLOSED" },
    });
  });

  it("rejects a website on another domain", async () => {
    fake.queue([openClaim]);
    const res = await submitClaimProofAction(null, makeForm({ ...baseEntries, website: "https://evil.example" }));
    expect(res).toEqual({
      ok: false,
      error: {
        code: "WEBSITE_DOMAIN_MISMATCH",
        message: "Website must be on nimbus.example.",
        field: "website",
      },
    });
    expect(mockCheckDns).not.toHaveBeenCalled();
  });

  it("explains the missing TXT record in DNS mode", async () => {
    fake.queue([openClaim]);
    mockCheckDns.mockResolvedValue(false);
    const res = await submitClaimProofAction(null, makeForm(baseEntries));
    expect(res).toEqual({
      ok: false,
      error: {
        code: "DNS_NOT_FOUND",
        message: "TXT record offerprint-verify=tok123 was not found at _offerprint.nimbus.example.",
      },
    });
    expect(mockCheckDns).toHaveBeenCalledWith("nimbus.example", "tok123");
    expect(entriesOf(fake, "update")).toHaveLength(0);
  });

  it("submits the claim after DNS verification, keeping the previous letter reference", async () => {
    fake.queue([openClaim]);
    mockCheckDns.mockResolvedValue(true);
    const res = await submitClaimProofAction(null, makeForm(baseEntries));
    expect(res).toEqual({
      ok: true,
      data: { message: "DNS TXT verified and claim submitted for admin review.", dnsVerified: true },
    });
    const updates = entriesOf(fake, "update");
    const orgSet = chainArg(updates[0], "set") as Record<string, unknown>;
    expect(orgSet).toMatchObject({
      legalName: "Nimbus Ledger Pvt Ltd",
      registrationKind: "cin",
      website: "https://www.nimbus.example",
    });
    expect(orgSet.dnsVerifiedAt).toBeInstanceOf(Date);
    expect(chainArg(updates[1], "set")).toEqual({ authorizationDocumentId: "doc-old", status: "submitted" });
    expect(mockAudit).toHaveBeenCalledWith(
      expect.objectContaining({
        action: "org.claim_submitted",
        entityId: CLAIM_ID,
        payload: { orgId: "org-1", mode: "dns", dnsOk: true },
      }),
    );
    expect(mockRevalidate).toHaveBeenCalledWith(`/org/claim/${CLAIM_ID}`);
  });

  it.each([
    ["missing", {}],
    ["empty", { authorizationFile: new File([], "e.pdf") }],
  ])("requires a letter file in letter mode (%s)", async (_n, extra) => {
    fake.queue([openClaim]);
    const res = await submitClaimProofAction(null, makeForm({ ...baseEntries, mode: "letter", ...extra }));
    expect(res).toMatchObject({ error: { code: "MISSING_FILE", field: "authorizationFile" } });
    expect(mockStore).not.toHaveBeenCalled();
    expect(mockCheckDns).not.toHaveBeenCalled();
  });

  it("surfaces a rejected letter file", async () => {
    fake.queue([openClaim]);
    mockStore.mockResolvedValue({ ok: false, message: "Only PDF, PNG, JPEG or WebP." });
    const res = await submitClaimProofAction(
      null,
      makeForm({ ...baseEntries, mode: "letter", authorizationFile: letter() }),
    );
    expect(res).toEqual({
      ok: false,
      error: { code: "INVALID_FILE", message: "Only PDF, PNG, JPEG or WebP.", field: "authorizationFile" },
    });
    expect(entriesOf(fake, "update")).toHaveLength(0);
  });

  it("stores the letter, links it and leaves DNS verification unset", async () => {
    fake.queue([openClaim]);
    mockStore.mockResolvedValue({ ok: true, documentId: "doc-new" });
    const res = await submitClaimProofAction(
      null,
      makeForm({ ...baseEntries, mode: "letter", authorizationFile: letter() }),
    );
    expect(res).toEqual({
      ok: true,
      data: {
        message: "Authorization letter uploaded and claim submitted for admin review.",
        dnsVerified: false,
      },
    });
    expect(mockStore).toHaveBeenCalledWith(
      expect.objectContaining({ kind: "authorization", ownerUserId: "user-1", orgId: "org-1" }),
    );
    const updates = entriesOf(fake, "update");
    expect((chainArg(updates[0], "set") as Record<string, unknown>).dnsVerifiedAt).toBeUndefined();
    expect(chainArg(updates[1], "set")).toEqual({ authorizationDocumentId: "doc-new", status: "submitted" });
    expect(mockAudit).toHaveBeenCalledWith(
      expect.objectContaining({ payload: { orgId: "org-1", mode: "letter", dnsOk: false } }),
    );
  });
});

describe("startTakeoverClaimAction", () => {
  const callAndCatch = async () => {
    try {
      await startTakeoverClaimAction();
    } catch (error) {
      return error instanceof Error ? error.message : String(error);
    }
    return null;
  };

  it.each([
    ["no session", null],
    ["a candidate", makeSession({ user: { kind: "candidate" } })],
    ["a platform admin", makeSession({ user: { kind: "platform_admin" } })],
  ])("only allows staff (%s)", async (_n, ctx) => {
    mockGetSessionContext.mockResolvedValue(ctx);
    expect(await startTakeoverClaimAction()).toEqual({
      ok: false,
      error: { code: "FORBIDDEN", message: "Only staff accounts can file a takeover." },
    });
    expect(fake.history).toHaveLength(0);
  });

  it("rejects an email without a registrable domain", async () => {
    mockGetSessionContext.mockResolvedValue(makeSession({ user: { email: "tara@localhost" } }));
    expect(await startTakeoverClaimAction()).toMatchObject({ error: { code: "INVALID_DOMAIN" } });
  });

  it("needs a verified organization on the staff member's domain", async () => {
    fake.queue([]);
    expect(await startTakeoverClaimAction()).toMatchObject({ error: { code: "NOT_FOUND" } });
  });

  it.each([
    ["an owner", { role: "owner", permissions: [] }],
    ["a member who can manage the team", { role: "member", permissions: ["manage_team"] }],
  ])("refuses when the org already has %s", async (_n, member) => {
    fake.queue([{ id: "org-1" }], [member]);
    expect(await startTakeoverClaimAction()).toMatchObject({ error: { code: "ADMIN_EXISTS" } });
    expect(entriesOf(fake, "insert")).toHaveLength(0);
  });

  it("files a takeover claim, audits and redirects to it", async () => {
    fake.queue([{ id: "org-1" }], [{ role: "member", permissions: ["issue_offers"] }], [{ id: "claim-9" }]);
    expect(await callAndCatch()).toBe("REDIRECT:/org/claim/claim-9");
    const values = chainArg(entriesOf(fake, "insert")[0], "values") as Record<string, unknown>;
    expect(values).toMatchObject({
      kind: "takeover",
      domain: "nimbus.example",
      orgId: "org-1",
      claimantUserId: "user-1",
      status: "pending",
    });
    expect(values.dnsToken).toMatch(/^[0-9a-f]{32}$/);
    expect((values.expiresAt as Date).getTime()).toBeGreaterThan(Date.now());
    expect(mockAudit).toHaveBeenCalledWith(
      expect.objectContaining({ action: "org.takeover_started", entityId: "claim-9", payload: { orgId: "org-1" } }),
    );
  });

  it("files a claim when there are no active members at all", async () => {
    fake.queue([{ id: "org-1" }], [], [{ id: "claim-10" }]);
    expect(await callAndCatch()).toBe("REDIRECT:/org/claim/claim-10");
  });
});
