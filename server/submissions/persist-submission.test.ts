import { beforeEach, describe, expect, it, vi } from "vitest";
import type { OfferLetterExtraction } from "@/lib/ai/schemas";
import { createFakeDb } from "@/tests/helpers/fake-db";
import { countOps, payloadsOf } from "@/tests/helpers/db-payloads";
import { persistSubmission, type PersistSubmissionParams } from "./persist-submission";

let fake = createFakeDb();
const mocks = vi.hoisted(() => ({ appendAuditEntry: vi.fn() }));

vi.mock("@/server/db", () => ({ getDb: () => fake.db }));
vi.mock("@/server/audit/append-audit-entry", () => ({ appendAuditEntry: mocks.appendAuditEntry }));

const extraction: OfferLetterExtraction = {
  issuerName: "Evil Corp",
  issuerEmail: null,
  issuerWebsite: null,
  offerCode: null,
  candidateName: "Asha Rao",
  candidateEmail: null,
  role: "SDE",
  location: null,
  annualCtc: 900000,
  annualFixed: 800000,
  annualVariable: 100000,
  offerDate: "2026-11-01",
  joiningDate: null,
  expiryDate: null,
  signatoryName: null,
  signatoryTitle: null,
  redFlags: [],
  notes: [],
  documentText: "",
};

function params(overrides: Partial<PersistSubmissionParams> = {}): PersistSubmissionParams {
  return {
    uploader: { id: "u1", email: "asha@inbox.example" },
    confirmed: {
      documentId: "doc-1",
      fileSha256: "f".repeat(64),
      pdfTextLayer: "",
      extractionJson: "{}",
      issuerName: "Evil Corp",
      issuerEmail: "",
      issuerWebsite: "",
      offerCode: "",
      candidateName: "Asha Rao",
      role: "SDE",
      location: "",
      annualCtc: 900000,
      annualFixed: 800000,
      annualVariable: 100000,
      offerDate: "2026-11-01",
      joiningDate: "",
      expiryDate: "",
    },
    extraction,
    checkResult: {
      checks: [],
      fieldResults: {},
      verificationStatus: "Pending Verification",
      scamWarning: false,
      autoCaseTarget: null,
    },
    explanation: null,
    lookups: {
      matchedByCodeOffer: null,
      matchedIssuerOrg: null,
      domainBlocklisted: false,
      nameMatchedOrgDomain: null,
      fileSeenOnOtherAccountOfferIds: [],
      fingerprintSeenOnOtherAccountOfferIds: [],
    },
    normalized: {
      issuerDomain: "evil.example",
      issuerEmail: null,
      issuerWebsite: null,
      offerCode: null,
      fingerprint: "fp",
    },
    ...overrides,
  };
}

// execute (code seq), insert offer, insert submission
function queueCore() {
  fake.queue({ rows: [{ n: "5" }] }, [{ id: "offer-1" }], [{ id: "sub-1" }]);
}

describe("persistSubmission", () => {
  beforeEach(() => {
    fake = createFakeDb();
    vi.clearAllMocks();
  });

  it("stores an uploaded offer, a submission, an open verification request, a notification and an audit entry", async () => {
    queueCore();
    const id = await persistSubmission(params());
    expect(id).toBe("sub-1");

    const inserts = payloadsOf(fake, "insert") as Array<Record<string, unknown>>;
    const [offerRow, subRow, vrRow, noteRow] = inserts;
    expect(offerRow).toMatchObject({
      source: "uploaded",
      orgId: null,
      issuerDomain: "evil.example",
      candidateUserId: "u1",
      verificationStatus: "Pending Verification",
      location: null,
      joiningDate: null,
      expiresOn: null,
      letterDocumentId: "doc-1",
      fingerprint: "fp",
    });
    expect(String(offerRow.code)).toMatch(/^OP-\d{4}-000005$/);
    expect(subRow).toMatchObject({ offerId: "offer-1", uploaderUserId: "u1", explanation: null, matchedOfferId: null });
    expect(vrRow).toMatchObject({ offerId: "offer-1", submissionId: "sub-1", domain: "evil.example", orgId: null, status: "open" });
    expect(noteRow).toMatchObject({ userId: "u1", type: "submission.checked", href: "/submissions/sub-1" });
    expect(inserts).toHaveLength(4);
    expect(mocks.appendAuditEntry).toHaveBeenCalledWith(
      expect.objectContaining({
        action: "submission.checked",
        entityId: "sub-1",
        payload: { offerId: "offer-1", verificationStatus: "Pending Verification" },
      }),
      fake.db,
    );
  });

  it("routes the request to a verified matched org, but not to an unverified one", async () => {
    queueCore();
    const org = { id: "org-1", displayName: "Nimbus", primaryDomain: "nimbus.example", status: "verified" };
    await persistSubmission(params({ lookups: { ...params().lookups, matchedIssuerOrg: org } }));
    const inserts = payloadsOf(fake, "insert") as Array<Record<string, unknown>>;
    expect(inserts[0].orgId).toBe("org-1");
    expect(inserts[2].orgId).toBe("org-1");

    fake = createFakeDb();
    queueCore();
    await persistSubmission(params({ lookups: { ...params().lookups, matchedIssuerOrg: { ...org, status: "pending" } } }));
    expect((payloadsOf(fake, "insert") as Array<Record<string, unknown>>)[2].orgId).toBeNull();
  });

  it("links the matched issued offer only when the submission ended up Verified, and opens no request", async () => {
    queueCore();
    const matched = {
      id: "issued-1",
      code: "OP-2026-000001",
      orgId: "org-1",
      issuerDomain: "nimbus.example",
      issuerNameAtIssue: "Nimbus",
      candidateUserId: "u1",
      candidateEmail: null,
      candidateName: "Asha Rao",
      role: "SDE",
      annualCtc: 900000,
      annualFixed: 800000,
      annualVariable: 100000,
      offerDate: "2026-11-01",
      joiningDate: null,
      signatureValid: true,
    };
    await persistSubmission(
      params({
        checkResult: { ...params().checkResult, verificationStatus: "Verified" },
        lookups: { ...params().lookups, matchedByCodeOffer: matched },
      }),
    );
    const inserts = payloadsOf(fake, "insert") as Array<Record<string, unknown>>;
    expect(inserts[1].matchedOfferId).toBe("issued-1");
    expect(inserts).toHaveLength(3);

    fake = createFakeDb();
    queueCore();
    await persistSubmission(
      params({
        checkResult: { ...params().checkResult, verificationStatus: "Rejected" },
        lookups: { ...params().lookups, matchedByCodeOffer: matched },
      }),
    );
    expect((payloadsOf(fake, "insert") as Array<Record<string, unknown>>)[1].matchedOfferId).toBeNull();
  });

  it("opens a system case against the uploader with one evidence row per failed check", async () => {
    fake.queue({ rows: [{ n: 1 }] }, [{ id: "offer-1" }], [{ id: "sub-1" }], [{ id: "case-1" }]);
    const checks = [
      { code: "FILE_SEEN_ON_OTHER_ACCOUNT", strength: "strong" as const, passed: false, detail: "Seen elsewhere", evidenceIds: [] },
      { code: "SIGNATURE_VALID", strength: "proven" as const, passed: true, detail: "ok", evidenceIds: [] },
      { code: "FINGERPRINT_SEEN_ON_OTHER_ACCOUNT", strength: "strong" as const, passed: false, detail: "Same fingerprint", evidenceIds: [] },
    ];
    await persistSubmission(
      params({ checkResult: { ...params().checkResult, checks, autoCaseTarget: "uploader", verificationStatus: "Rejected" } }),
    );
    const inserts = payloadsOf(fake, "insert") as Array<Record<string, unknown>>;
    const caseRow = inserts.find((r) => r.source === "system");
    expect(caseRow).toMatchObject({
      reportedByUserId: null,
      targetType: "candidate",
      targetUserId: "u1",
      targetDomain: null,
      offerId: "offer-1",
      status: "reported",
    });
    expect(caseRow?.description).toContain("FILE_SEEN_ON_OTHER_ACCOUNT, FINGERPRINT_SEEN_ON_OTHER_ACCOUNT");
    const evidence = inserts.filter((r) => "caseId" in r);
    expect(evidence.map((e) => e.note)).toEqual([
      "FILE_SEEN_ON_OTHER_ACCOUNT: Seen elsewhere",
      "FINGERPRINT_SEEN_ON_OTHER_ACCOUNT: Same fingerprint",
    ]);
    expect(evidence[0]).toMatchObject({ caseId: "case-1", documentId: "doc-1", strength: "strong", addedBy: "u1" });
  });

  it("targets the issuer domain for domain-level automatic cases", async () => {
    fake.queue({ rows: [{ n: 1 }] }, [{ id: "offer-1" }], [{ id: "sub-1" }], [{ id: "case-1" }]);
    await persistSubmission(
      params({ checkResult: { ...params().checkResult, autoCaseTarget: "domain", verificationStatus: "Rejected" } }),
    );
    const caseRow = (payloadsOf(fake, "insert") as Array<Record<string, unknown>>).find((r) => r.source === "system");
    expect(caseRow).toMatchObject({ targetType: "domain", targetUserId: null, targetDomain: "evil.example" });
  });

  it("copies optional dates and location, and keeps the AI explanation when present", async () => {
    queueCore();
    const base = params();
    await persistSubmission({
      ...base,
      confirmed: { ...base.confirmed, location: "Pune", joiningDate: "2026-12-01", expiryDate: "2026-11-30" },
      explanation: { headline: "Looks fine", explanation: "All fields match.", nextSteps: [] },
    });
    const [offerRow, subRow] = payloadsOf(fake, "insert") as Array<Record<string, unknown>>;
    expect(offerRow).toMatchObject({ location: "Pune", joiningDate: "2026-12-01", expiresOn: "2026-11-30" });
    expect(subRow.explanation).toEqual({ headline: "Looks fine", explanation: "All fields match.", nextSteps: [] });
    expect(countOps(fake, "update")).toBe(0);
  });
});
