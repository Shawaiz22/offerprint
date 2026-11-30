import { generateKeyPairSync } from "node:crypto";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { computeOfferFingerprint, verifyOfferSignature } from "@/lib/crypto/offer-signature";
import { createFakeDb } from "@/tests/helpers/fake-db";
import { payloadsOf } from "@/tests/helpers/db-payloads";
import { createIssuedOfferRow, type CreateIssuedOfferInput } from "./create-issued-offer";

const keys = generateKeyPairSync("ed25519");
const PRIVATE = keys.privateKey.export({ format: "der", type: "pkcs8" }).toString("base64");
const PUBLIC = keys.publicKey.export({ format: "der", type: "spki" }).toString("base64");
const DOC_KEY = Buffer.alloc(32, 3).toString("base64");

const mocks = vi.hoisted(() => ({ generateOfferLetterPdf: vi.fn() }));

vi.mock("@/lib/env", () => ({
  getEnv: () => ({
    OFFERPRINT_SIGNING_PRIVATE_KEY: PRIVATE,
    DOCUMENT_ENCRYPTION_KEY: DOC_KEY,
  }),
}));
vi.mock("@/server/offers/generate-letter-pdf", () => ({ generateOfferLetterPdf: mocks.generateOfferLetterPdf }));

const baseInput: CreateIssuedOfferInput = {
  orgId: "org-1",
  issuerDomain: "nimbusledger.example",
  issuerName: "Nimbus Ledger",
  batchId: "batch-1",
  issuedByMembershipId: "mem-1",
  candidateName: "  Asha Rao ",
  candidateEmail: " Asha@Inbox.Example ",
  role: " SDE ",
  location: " Pune ",
  annualCtc: 1200000,
  annualFixed: 1000000,
  annualVariable: 200000,
  offerDate: "2026-11-01",
  joiningDate: "2026-12-15",
  expiresOn: null,
  sendAfter: new Date("2026-11-01T10:10:00Z"),
};

describe("createIssuedOfferRow", () => {
  let fake = createFakeDb();

  beforeEach(() => {
    fake = createFakeDb();
    vi.clearAllMocks();
    mocks.generateOfferLetterPdf.mockResolvedValue(Buffer.from("%PDF-generated"));
  });

  it("allocates the next code, signs the payload and stores a normalized verified offer", async () => {
    fake.queue({ rows: [{ n: "42" }] }, [{ id: "doc-1" }], [{ id: "offer-1" }]);
    const res = await createIssuedOfferRow(fake.db as never, baseInput);

    const year = new Date().getUTCFullYear();
    expect(res.code).toBe(`OP-${year}-000042`);
    expect(res).toMatchObject({ id: "offer-1", letterDocumentId: "doc-1" });
    expect(res.verifyToken.length).toBeGreaterThanOrEqual(22);

    const [docRow, offerRow] = payloadsOf(fake, "insert") as Array<Record<string, unknown>>;
    expect(docRow).toMatchObject({ kind: "issued_letter", mime: "application/pdf", orgId: "org-1", ownerUserId: null });
    expect(offerRow).toMatchObject({
      source: "issued",
      candidateEmail: "asha@inbox.example",
      candidateName: "Asha Rao",
      role: "SDE",
      location: "Pune",
      verificationStatus: "Verified",
      offerStatus: "Offered",
      candidateUserId: null,
      sentAt: null,
      letterDocumentId: "doc-1",
    });
    expect(offerRow.fingerprint).toBe(
      computeOfferFingerprint({
        candidateName: baseInput.candidateName,
        issuerDomain: baseInput.issuerDomain,
        role: baseInput.role,
        annualCtc: baseInput.annualCtc,
        offerDate: baseInput.offerDate,
      }),
    );
    expect(
      verifyOfferSignature(
        {
          version: offerRow.signedPayloadVersion as number,
          code: res.code,
          orgId: "org-1",
          issuerDomain: "nimbusledger.example",
          candidateName: baseInput.candidateName,
          role: baseInput.role,
          annualCtc: baseInput.annualCtc,
          annualFixed: baseInput.annualFixed,
          annualVariable: baseInput.annualVariable,
          offerDate: baseInput.offerDate,
          joiningDate: baseInput.joiningDate,
          expiresOn: null,
        },
        offerRow.signature as string,
        PUBLIC,
      ),
    ).toBe(true);
  });

  it("generates the letter PDF with the allocated code and token when none is attached", async () => {
    fake.queue({ rows: [{ n: 7 }] }, [{ id: "d" }], [{ id: "o" }]);
    const res = await createIssuedOfferRow(fake.db as never, baseInput);
    expect(mocks.generateOfferLetterPdf).toHaveBeenCalledWith(
      expect.objectContaining({ code: res.code, verifyToken: res.verifyToken, issuerName: "Nimbus Ledger" }),
    );
  });

  it("uses an attached PDF as is and honors optional overrides", async () => {
    const attached = Buffer.from("%PDF-attached-by-hr");
    fake.queue({ rows: [] }, [{ id: "d" }], [{ id: "o" }]);
    const res = await createIssuedOfferRow(fake.db as never, {
      ...baseInput,
      location: null,
      attachedPdfBuffer: attached,
      candidateUserId: "u-1",
      offerStatus: "Accepted",
      sentAt: new Date("2026-11-02T00:00:00Z"),
    });
    expect(mocks.generateOfferLetterPdf).not.toHaveBeenCalled();
    expect(res.code.endsWith("-000001")).toBe(true);
    const [docRow, offerRow] = payloadsOf(fake, "insert") as Array<Record<string, unknown>>;
    expect(docRow.sizeBytes).toBe(attached.length);
    expect(offerRow).toMatchObject({ candidateUserId: "u-1", offerStatus: "Accepted", location: null });
    expect(offerRow.sentAt).toEqual(new Date("2026-11-02T00:00:00Z"));
  });
});
