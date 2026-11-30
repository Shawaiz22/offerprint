import { createHash } from "node:crypto";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { createFakeDb } from "@/tests/helpers/fake-db";
import { makeSessionContext } from "@/tests/helpers/session-context";
import { uploadAndExtractAction } from "./submission-upload";

let fake = createFakeDb();
const mocks = vi.hoisted(() => ({
  getSessionContext: vi.fn(),
  checkRateLimit: vi.fn(),
  extractOfferLetterWithAi: vi.fn(),
  storeEncryptedDocument: vi.fn(),
  extractText: vi.fn(),
}));

vi.mock("@/server/db", () => ({ getDb: () => fake.db }));
vi.mock("@/server/auth/guards", () => ({ getSessionContext: mocks.getSessionContext }));
vi.mock("@/server/rate-limit", () => ({ checkRateLimit: mocks.checkRateLimit }));
vi.mock("@/lib/ai/client", () => ({ extractOfferLetterWithAi: mocks.extractOfferLetterWithAi }));
vi.mock("@/server/documents/store", () => ({ storeEncryptedDocument: mocks.storeEncryptedDocument }));
vi.mock("unpdf", () => ({ extractText: mocks.extractText }));

const PDF = Buffer.concat([Buffer.from("%PDF-1.4\n"), Buffer.from("offer letter body")]);
const PNG = Buffer.concat([Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]), Buffer.from("png")]);
const sha = (b: Buffer) => createHash("sha256").update(b).digest("hex");

function formWith(bytes: Buffer | null, name = "letter.pdf"): FormData {
  const data = new FormData();
  if (bytes) data.set("letterFile", new File([new Uint8Array(bytes)], name));
  return data;
}

const extraction = { issuerName: "Nimbus Ledger", redFlags: [], notes: [], documentText: "text" };

describe("uploadAndExtractAction", () => {
  beforeEach(() => {
    fake = createFakeDb();
    vi.clearAllMocks();
    mocks.getSessionContext.mockResolvedValue(makeSessionContext());
    mocks.checkRateLimit.mockResolvedValue({ allowed: true });
    mocks.extractOfferLetterWithAi.mockResolvedValue({ ok: true, data: extraction });
    mocks.storeEncryptedDocument.mockResolvedValue({ ok: true, documentId: "doc-1" });
    mocks.extractText.mockResolvedValue({ text: "Pay a registration fee" });
  });

  it("denies visitors and non-candidates", async () => {
    mocks.getSessionContext.mockResolvedValueOnce(null);
    expect(await uploadAndExtractAction(null, formWith(PDF))).toMatchObject({ ok: false, error: { code: "FORBIDDEN" } });
    mocks.getSessionContext.mockResolvedValueOnce(makeSessionContext({ user: { kind: "staff" } }));
    expect(await uploadAndExtractAction(null, formWith(PDF))).toMatchObject({ ok: false, error: { code: "FORBIDDEN" } });
    expect(mocks.extractOfferLetterWithAi).not.toHaveBeenCalled();
  });

  it("blocks restricted accounts but not accounts with only a warning", async () => {
    const now = Date.now();
    const freeze = { level: "freeze" as const, startsAt: new Date(now - 1000), endsAt: null, liftedAt: null };
    mocks.getSessionContext.mockResolvedValueOnce(makeSessionContext({ sanctions: [freeze] }));
    expect(await uploadAndExtractAction(null, formWith(PDF))).toMatchObject({ ok: false, error: { code: "SANCTIONED" } });
    expect(mocks.checkRateLimit).not.toHaveBeenCalled();

    const warning = { ...freeze, level: "warning" as const };
    mocks.getSessionContext.mockResolvedValueOnce(makeSessionContext({ sanctions: [warning] }));
    fake.queue([]);
    expect((await uploadAndExtractAction(null, formWith(PDF))).ok).toBe(true);
  });

  it("rate limits by user id", async () => {
    mocks.checkRateLimit.mockResolvedValueOnce({ allowed: false });
    expect(await uploadAndExtractAction(null, formWith(PDF))).toMatchObject({ ok: false, error: { code: "RATE_LIMITED" } });
    expect(mocks.checkRateLimit).toHaveBeenCalledWith("upload", "user-1");
  });

  it("requires a non-empty file", async () => {
    expect(await uploadAndExtractAction(null, formWith(null))).toMatchObject({ ok: false, error: { code: "MISSING_FILE" } });
    expect(await uploadAndExtractAction(null, formWith(Buffer.alloc(0)))).toMatchObject({
      ok: false,
      error: { code: "MISSING_FILE" },
    });
  });

  it("rejects content that is not a PDF or image even with a .pdf name", async () => {
    const res = await uploadAndExtractAction(null, formWith(Buffer.from("MZ executable"), "letter.pdf"));
    expect(res).toMatchObject({ ok: false, error: { code: "INVALID_FILE" } });
    expect(mocks.extractOfferLetterWithAi).not.toHaveBeenCalled();
    expect(mocks.storeEncryptedDocument).not.toHaveBeenCalled();
  });

  it("short-circuits when the same account already uploaded this exact file", async () => {
    fake.queue([{ id: "sub-9" }]);
    const res = await uploadAndExtractAction(null, formWith(PDF));
    expect(res).toMatchObject({
      ok: true,
      data: { documentId: "", fileSha256: sha(PDF), alreadyUploadedSubmissionId: "sub-9", pdfTextLayer: "" },
    });
    expect(mocks.extractOfferLetterWithAi).not.toHaveBeenCalled();
    expect(mocks.storeEncryptedDocument).not.toHaveBeenCalled();
  });

  it("extracts with Gemini, reads the PDF text layer, and stores the encrypted original", async () => {
    fake.queue([]);
    const res = await uploadAndExtractAction(null, formWith(PDF));
    expect(res).toEqual({
      ok: true,
      data: { documentId: "doc-1", fileSha256: sha(PDF), pdfTextLayer: "Pay a registration fee", extraction },
    });
    expect(mocks.extractOfferLetterWithAi).toHaveBeenCalledWith({
      fileBytes: PDF,
      mimeType: "application/pdf",
      fileSha256: sha(PDF),
    });
    expect(mocks.storeEncryptedDocument).toHaveBeenCalledWith(
      expect.objectContaining({ kind: "offer_letter", ownerUserId: "user-1", orgId: null }),
    );
  });

  it("caps the text layer at 12000 characters and tolerates unreadable PDFs", async () => {
    fake.queue([]);
    mocks.extractText.mockResolvedValueOnce({ text: "x".repeat(20000) });
    const long = await uploadAndExtractAction(null, formWith(PDF));
    expect(long.ok && long.data.pdfTextLayer.length).toBe(12000);

    fake.queue([]);
    mocks.extractText.mockRejectedValueOnce(new Error("bad pdf"));
    const broken = await uploadAndExtractAction(null, formWith(PDF));
    expect(broken.ok && broken.data.pdfTextLayer).toBe("");

    fake.queue([]);
    mocks.extractText.mockResolvedValueOnce({});
    const missing = await uploadAndExtractAction(null, formWith(PDF));
    expect(missing.ok && missing.data.pdfTextLayer).toBe("");
  });

  it("skips the PDF text layer for images", async () => {
    fake.queue([]);
    const res = await uploadAndExtractAction(null, formWith(PNG, "scan.png"));
    expect(res.ok && res.data.pdfTextLayer).toBe("");
    expect(mocks.extractText).not.toHaveBeenCalled();
    expect(mocks.extractOfferLetterWithAi).toHaveBeenCalledWith(expect.objectContaining({ mimeType: "image/png" }));
  });

  it("passes AI failures through without storing the file", async () => {
    fake.queue([]);
    mocks.extractOfferLetterWithAi.mockResolvedValueOnce({
      ok: false,
      error: { code: "AI_UNAVAILABLE", message: "Try again." },
    });
    expect(await uploadAndExtractAction(null, formWith(PDF))).toEqual({
      ok: false,
      error: { code: "AI_UNAVAILABLE", message: "Try again." },
    });
    expect(mocks.storeEncryptedDocument).not.toHaveBeenCalled();
  });

  it("reports a storage failure", async () => {
    fake.queue([]);
    mocks.storeEncryptedDocument.mockResolvedValueOnce({ ok: false, message: "No space" });
    expect(await uploadAndExtractAction(null, formWith(PDF))).toEqual({
      ok: false,
      error: { code: "STORE_FAILED", message: "No space" },
    });
  });
});
