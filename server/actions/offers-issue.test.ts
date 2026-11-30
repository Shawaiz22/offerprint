import { beforeEach, describe, expect, it, vi } from "vitest";
import { createFakeDb } from "@/tests/helpers/fake-db";
import { countOps, payloadsOf } from "@/tests/helpers/db-payloads";
import { makeStaffSession } from "@/tests/helpers/session-context";
import { issueBulkBatchAction, issueSingleOfferAction } from "./offers-issue";

let fake = createFakeDb();
const mocks = vi.hoisted(() => ({
  requirePermission: vi.fn(),
  appendAuditEntry: vi.fn(),
  createIssuedOfferRow: vi.fn(),
  publishJSON: vi.fn(),
  env: { QSTASH_TOKEN: "qt", QSTASH_URL: "https://qstash.test", APP_URL: "https://offerprint.test/" },
}));

vi.mock("@/server/db", () => ({ getDb: () => fake.db }));
vi.mock("@/server/auth/guards", () => ({ requirePermission: mocks.requirePermission }));
vi.mock("@/server/audit/append-audit-entry", () => ({ appendAuditEntry: mocks.appendAuditEntry }));
vi.mock("@/server/offers/create-issued-offer", () => ({ createIssuedOfferRow: mocks.createIssuedOfferRow }));
vi.mock("@/lib/env", () => ({ getEnv: () => mocks.env }));
vi.mock("@upstash/qstash", () => ({
  Client: class {
    publishJSON = mocks.publishJSON;
  },
}));
vi.mock("next/navigation", () => ({
  redirect: (url: string) => {
    throw new Error(`REDIRECT:${url}`);
  },
}));

const PDF = Buffer.concat([Buffer.from("%PDF-1.4\n"), Buffer.from("hr letter")]);

function singleForm(overrides: Record<string, string | File> = {}): FormData {
  const data = new FormData();
  const base: Record<string, string | File> = {
    candidateName: "Asha Rao",
    candidateEmail: "asha@inbox.example",
    role: "SDE",
    annualCtc: "1200000",
    annualFixed: "1000000",
    offerDate: "2026-11-01",
    ...overrides,
  };
  for (const [k, v] of Object.entries(base)) data.set(k, v);
  return data;
}

async function run<T>(fn: () => Promise<T>): Promise<T | string> {
  try {
    return await fn();
  } catch (error) {
    return error instanceof Error ? error.message : "unknown";
  }
}

const CSV_HEADER =
  "candidate_name,candidate_email,role,location,annual_ctc,annual_fixed,annual_variable,offer_date,joining_date,expires_on";
const CLEAN_ROW = "Neha Iyer,neha.iyer@inbox.example,SDE,Pune,1000000,900000,100000,2026-11-15,,";
const TYPO_ROW = "Riya Verma,riya.verma@gmial.com,SDE,Pune,1000000,900000,100000,2026-11-15,,";
const BROKEN_ROW = "Aman Khanna,aman.khanna@inbox.example,Pune,1050000,950000,100000,2026-11-15,2027-06-01,,";

function bulkForm(rows: string[], checked: string[] = []): FormData {
  const data = new FormData();
  data.set("csvText", [CSV_HEADER, ...rows].join("\n"));
  for (const n of checked) data.append("checkedRow", n);
  return data;
}

describe("issueSingleOfferAction", () => {
  beforeEach(() => {
    fake = createFakeDb();
    vi.clearAllMocks();
    mocks.requirePermission.mockResolvedValue({ ok: true, data: makeStaffSession() });
    mocks.createIssuedOfferRow.mockResolvedValue({ id: "offer-1", code: "OP-1" });
    mocks.publishJSON.mockResolvedValue({ messageId: "msg-1" });
    mocks.env.QSTASH_TOKEN = "qt";
    mocks.env.APP_URL = "https://offerprint.test/";
  });

  it("denies callers without issue_offers and callers without an org", async () => {
    const denied = { ok: false, error: { code: "FORBIDDEN", message: "no" } };
    mocks.requirePermission.mockResolvedValueOnce(denied);
    expect(await issueSingleOfferAction(null, singleForm())).toBe(denied);
    expect(mocks.requirePermission).toHaveBeenCalledWith("issue_offers");

    mocks.requirePermission.mockResolvedValueOnce({ ok: true, data: makeStaffSession({ organization: null }) });
    expect(await issueSingleOfferAction(null, singleForm())).toMatchObject({ ok: false, error: { code: "NO_ORG" } });
    expect(fake.history).toHaveLength(0);
  });

  it("rejects invalid fields before any write", async () => {
    const invalid: Array<Record<string, string>> = [{ candidateEmail: "not-an-email" }, { annualCtc: "-1" }, { offerDate: "tomorrow" }, { role: "x" }];
    for (const bad of invalid) {
      expect(await issueSingleOfferAction(null, singleForm(bad))).toMatchObject({
        ok: false,
        error: { code: "VALIDATION_ERROR" },
      });
    }
    expect(fake.history).toHaveLength(0);
    expect(mocks.createIssuedOfferRow).not.toHaveBeenCalled();
  });

  it("rejects an attached letter that is not a real PDF", async () => {
    const png = new File([new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 1])], "x.pdf");
    const fake1 = new File([new Uint8Array(Buffer.from("not a pdf"))], "letter.pdf");
    for (const file of [png, fake1]) {
      expect(await issueSingleOfferAction(null, singleForm({ letterPdf: file }))).toMatchObject({
        ok: false,
        error: { code: "INVALID_PDF" },
      });
    }
    expect(fake.history).toHaveLength(0);
  });

  it("schedules a one-offer batch for the caller's own org, ignoring any org id in the form", async () => {
    fake.queue([{ id: "batch-1" }]);
    const res = await run(() => issueSingleOfferAction(null, singleForm({ orgId: "evil-org", location: "Pune", joiningDate: "2026-12-01" })));
    expect(res).toBe("REDIRECT:/hr/batches/batch-1");

    const [batchRow] = payloadsOf(fake, "insert") as Array<Record<string, unknown>>;
    expect(batchRow).toMatchObject({ orgId: "org-1", createdBy: "mem-1", rowCount: 1, status: "scheduled" });
    expect((batchRow.sendAfter as Date).getTime()).toBeGreaterThan(Date.now() + 9 * 60_000);

    expect(mocks.createIssuedOfferRow).toHaveBeenCalledWith(
      fake.db,
      expect.objectContaining({
        orgId: "org-1",
        issuerDomain: "nimbusledger.example",
        issuerName: "Nimbus Ledger",
        batchId: "batch-1",
        issuedByMembershipId: "mem-1",
        candidateEmail: "asha@inbox.example",
        location: "Pune",
        joiningDate: "2026-12-01",
        expiresOn: null,
        attachedPdfBuffer: null,
      }),
    );
    expect(mocks.appendAuditEntry).toHaveBeenCalledWith(
      expect.objectContaining({
        actorUserId: "staff-1",
        actorRole: "admin",
        action: "offer.issued",
        entityId: "offer-1",
        payload: { orgId: "org-1", batchId: "batch-1" },
      }),
      fake.db,
    );
  });

  it("passes an attached PDF through and schedules the send with QStash after the undo window", async () => {
    fake.queue([{ id: "batch-1" }]);
    await run(() => issueSingleOfferAction(null, singleForm({ letterPdf: new File([new Uint8Array(PDF)], "letter.pdf") })));
    expect(mocks.createIssuedOfferRow.mock.calls[0][1].attachedPdfBuffer).toEqual(PDF);
    expect(mocks.publishJSON).toHaveBeenCalledWith({
      url: "https://offerprint.test/api/jobs/send-batch",
      body: { batchId: "batch-1" },
      delay: 600,
    });
    expect(payloadsOf(fake, "update")).toEqual([{ qstashMessageId: "msg-1" }]);
  });

  it("still issues the batch when QStash is unconfigured, fails, or returns no id", async () => {
    mocks.env.QSTASH_TOKEN = "";
    fake.queue([{ id: "batch-1" }]);
    expect(await run(() => issueSingleOfferAction(null, singleForm()))).toBe("REDIRECT:/hr/batches/batch-1");
    expect(mocks.publishJSON).not.toHaveBeenCalled();

    mocks.env.QSTASH_TOKEN = "qt";
    fake = createFakeDb();
    fake.queue([{ id: "batch-2" }]);
    mocks.publishJSON.mockRejectedValueOnce(new Error("network"));
    expect(await run(() => issueSingleOfferAction(null, singleForm()))).toBe("REDIRECT:/hr/batches/batch-2");
    expect(countOps(fake, "update")).toBe(0);

    fake = createFakeDb();
    fake.queue([{ id: "batch-3" }]);
    mocks.publishJSON.mockResolvedValueOnce({});
    await run(() => issueSingleOfferAction(null, singleForm()));
    expect(countOps(fake, "update")).toBe(0);
  });
});

describe("issueBulkBatchAction", () => {
  beforeEach(() => {
    fake = createFakeDb();
    vi.clearAllMocks();
    mocks.requirePermission.mockResolvedValue({ ok: true, data: makeStaffSession() });
    mocks.createIssuedOfferRow.mockResolvedValue({ id: "offer-1" });
    mocks.publishJSON.mockResolvedValue({ messageId: "msg-1" });
  });

  it("denies callers without issue_offers", async () => {
    const denied = { ok: false, error: { code: "FORBIDDEN", message: "no" } };
    mocks.requirePermission.mockResolvedValueOnce(denied);
    expect(await issueBulkBatchAction(null, bulkForm([CLEAN_ROW]))).toBe(denied);
  });

  it("rejects an unreadable or empty CSV", async () => {
    const res = await issueBulkBatchAction(null, bulkForm([]));
    expect(res).toMatchObject({ ok: false, error: { code: "INVALID_CSV" } });
    expect(fake.history).toHaveLength(0);
  });

  it("blocks batches with blocking row errors", async () => {
    expect(await issueBulkBatchAction(null, bulkForm([CLEAN_ROW, BROKEN_ROW]))).toMatchObject({
      ok: false,
      error: { code: "CSV_ROW_ERRORS" },
    });
    expect(fake.history).toHaveLength(0);
  });

  it("requires every flagged row to be ticked as checked", async () => {
    expect(await issueBulkBatchAction(null, bulkForm([CLEAN_ROW, TYPO_ROW]))).toMatchObject({
      ok: false,
      error: { code: "UNCHECKED_FLAGS" },
    });
    expect(await issueBulkBatchAction(null, bulkForm([CLEAN_ROW, TYPO_ROW], ["2"]))).toMatchObject({
      ok: false,
      error: { code: "UNCHECKED_FLAGS" },
    });
    expect(fake.history).toHaveLength(0);
  });

  it("issues one offer per row in one scheduled batch and audits the count", async () => {
    fake.queue([{ id: "batch-9" }]);
    const res = await run(() => issueBulkBatchAction(null, bulkForm([CLEAN_ROW, TYPO_ROW], ["3"])));
    expect(res).toBe("REDIRECT:/hr/batches/batch-9");

    expect((payloadsOf(fake, "insert") as Array<Record<string, unknown>>)[0]).toMatchObject({
      orgId: "org-1",
      rowCount: 2,
      status: "scheduled",
    });
    expect(mocks.createIssuedOfferRow).toHaveBeenCalledTimes(2);
    expect(mocks.createIssuedOfferRow.mock.calls[0][1]).toMatchObject({
      candidateEmail: "neha.iyer@inbox.example",
      annualCtc: 1000000,
      batchId: "batch-9",
      joiningDate: null,
    });
    expect(mocks.appendAuditEntry).toHaveBeenCalledWith(
      expect.objectContaining({ action: "offer_batch.scheduled", entityId: "batch-9", payload: { orgId: "org-1", count: 2 } }),
      fake.db,
    );
    expect(payloadsOf(fake, "update")).toEqual([{ qstashMessageId: "msg-1" }]);
  });
});
