// @vitest-environment jsdom
import "@testing-library/jest-dom/vitest";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { UploadLetterFlow } from "@/components/candidate/UploadLetterFlow";
import { confirmSubmissionAction } from "@/server/actions/submission-confirm";
import { uploadAndExtractAction } from "@/server/actions/submission-upload";

vi.mock("@/server/actions/submission-upload", () => ({ uploadAndExtractAction: vi.fn() }));
vi.mock("@/server/actions/submission-confirm", () => ({ confirmSubmissionAction: vi.fn() }));

const uploadMock = vi.mocked(uploadAndExtractAction);
const confirmMock = vi.mocked(confirmSubmissionAction);

const DRAFT = {
  documentId: "00000000-0000-4000-8000-000000000001",
  fileSha256: "a".repeat(64),
  pdfTextLayer: "Nimbus Ledger offer",
  extraction: {
    issuerName: "Nimbus Ledger Pvt Ltd",
    issuerEmail: "hr@nimbusledger.example",
    issuerWebsite: "https://nimbusledger.example",
    offerCode: "OP-2026-000042",
    candidateName: "Riya Verma",
    candidateEmail: "riya.verma@inbox.example",
    role: "Software Engineer",
    location: "Pune",
    annualCtc: 950000,
    annualFixed: 850000,
    annualVariable: 100000,
    offerDate: "2026-11-15",
    joiningDate: null,
    expiryDate: null,
    signatoryName: null,
    signatoryTitle: null,
    redFlags: [],
    notes: [],
    documentText: "Nimbus Ledger offer",
  },
};

function pdfFile() {
  return new File(["%PDF-1.4"], "letter.pdf", { type: "application/pdf" });
}

/** jsdom keeps a chosen file out of validity checks, so submit the form directly after choosing one. */
async function chooseAndSubmitLetter(user: ReturnType<typeof userEvent.setup>) {
  const input = screen.getByLabelText("Offer letter file");
  await user.upload(input, pdfFile());
  const form = input.closest("form");
  if (!form) {
    throw new Error("The file input is not inside a form.");
  }
  fireEvent.submit(form);
}

describe("UploadLetterFlow", () => {
  beforeEach(() => {
    uploadMock.mockReset();
    confirmMock.mockReset();
  });

  it("starts with a labelled file input that accepts only letter formats", () => {
    render(<UploadLetterFlow />);
    const input = screen.getByLabelText("Offer letter file");
    expect(input).toBeRequired();
    expect(input).toHaveAttribute("accept", "application/pdf,image/png,image/jpeg,image/webp");
  });

  it("shows an upload error as an alert", async () => {
    uploadMock.mockResolvedValue({ ok: false, error: { code: "BAD_FILE", message: "Upload a PDF, PNG, JPEG or WebP file." } });
    const user = userEvent.setup();
    render(<UploadLetterFlow />);
    await chooseAndSubmitLetter(user);

    expect(await screen.findByRole("alert")).toHaveTextContent("Upload a PDF, PNG, JPEG or WebP file.");
  });

  it("links to the earlier result when the same file was uploaded before", async () => {
    uploadMock.mockResolvedValue({ ok: true, data: { ...DRAFT, alreadyUploadedSubmissionId: "sub-9" } });
    const user = userEvent.setup();
    render(<UploadLetterFlow />);
    await chooseAndSubmitLetter(user);

    expect(await screen.findByRole("link", { name: "View existing result" })).toHaveAttribute("href", "/submissions/sub-9");
  });

  it("fills the confirmation form from what was read and submits corrections", async () => {
    uploadMock.mockResolvedValue({ ok: true, data: DRAFT });
    confirmMock.mockResolvedValue({ ok: false, error: { code: "STOP", message: "Stopped for the test." } });
    const user = userEvent.setup();
    render(<UploadLetterFlow />);
    await chooseAndSubmitLetter(user);

    const company = await screen.findByLabelText("Company name");
    expect(company).toHaveValue("Nimbus Ledger Pvt Ltd");
    expect(screen.getByLabelText("Annual CTC (rupees)")).toHaveValue(950000);
    expect(screen.getByLabelText("Joining date")).toHaveValue("");

    await user.clear(screen.getByLabelText("Role"));
    await user.type(screen.getByLabelText("Role"), "Senior Engineer");
    await user.click(screen.getByRole("button", { name: "Check this letter" }));

    await waitFor(() => expect(confirmMock).toHaveBeenCalledTimes(1));
    const payload = confirmMock.mock.calls[0][1];
    expect(payload.get("role")).toBe("Senior Engineer");
    expect(payload.get("documentId")).toBe(DRAFT.documentId);
    expect(payload.get("fileSha256")).toBe(DRAFT.fileSha256);
    expect(JSON.parse(String(payload.get("extractionJson"))).role).toBe("Software Engineer");
  });

  it("shows the confirmation error above the fields", async () => {
    uploadMock.mockResolvedValue({ ok: true, data: DRAFT });
    confirmMock.mockResolvedValue({ ok: false, error: { code: "INVALID", message: "Check the CTC figures." } });
    const user = userEvent.setup();
    render(<UploadLetterFlow />);
    await chooseAndSubmitLetter(user);
    await user.click(await screen.findByRole("button", { name: "Check this letter" }));

    expect(await screen.findByRole("alert")).toHaveTextContent("Check the CTC figures.");
    expect(screen.getByLabelText("Company name")).toHaveValue("Nimbus Ledger Pvt Ltd");
  });

  it("shows the print loader with a step name while the letter is read", async () => {
    let finish: () => void = () => undefined;
    uploadMock.mockReturnValue(new Promise((resolve) => (finish = () => resolve({ ok: false, error: { code: "X", message: "Stopped." } }))));
    const user = userEvent.setup();
    render(<UploadLetterFlow />);
    await chooseAndSubmitLetter(user);

    expect(await screen.findByRole("status")).toHaveTextContent("Reading the letter");
    finish();
    await screen.findByRole("alert");
  });
});
