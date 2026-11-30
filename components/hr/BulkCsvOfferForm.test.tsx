// @vitest-environment jsdom
import "@testing-library/jest-dom/vitest";
import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { BulkCsvOfferForm } from "@/components/hr/BulkCsvOfferForm";
import { issueBulkBatchAction } from "@/server/actions/offers-issue";

vi.mock("@/server/actions/offers-issue", () => ({
  issueSingleOfferAction: vi.fn(),
  issueBulkBatchAction: vi.fn(),
}));

const bulkMock = vi.mocked(issueBulkBatchAction);

const HEADER =
  "candidate_name,candidate_email,role,location,annual_ctc,annual_fixed,annual_variable,offer_date,joining_date,expires_on";
const CLEAN_ROW = "Riya Verma,riya.verma@inbox.example,Software Engineer,Pune,950000,850000,100000,2026-11-15,2027-06-01,2026-12-15";
const TYPO_ROW = "Aman Khanna,aman.khanna@gmial.com,Software Engineer,Pune,950000,850000,100000,2026-11-15,2027-06-01,2026-12-15";
const SHIFTED_ROW = "Neha Iyer,neha.iyer@inbox.example,Pune,850000,750000,100000,2026-11-15,2027-06-01,2026-12-15,";

async function pasteCsv(user: ReturnType<typeof userEvent.setup>, rows: string[]) {
  await user.click(screen.getByLabelText("Or paste CSV rows"));
  await user.paste([HEADER, ...rows].join("\n"));
}

describe("BulkCsvOfferForm", () => {
  beforeEach(() => bulkMock.mockReset());

  it("shows nothing to submit until a CSV is pasted", () => {
    render(<BulkCsvOfferForm />);
    expect(screen.queryByRole("table")).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /^Issue / })).not.toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Download sample CSV" })).toHaveAttribute("href", "/api/offers/sample-csv");
  });

  it("previews each row and marks a clean row OK", async () => {
    const user = userEvent.setup();
    render(<BulkCsvOfferForm />);
    await pasteCsv(user, [CLEAN_ROW]);

    const table = await screen.findByRole("table", { name: "CSV preview with row checks" });
    expect(within(table).getByText("Riya Verma")).toBeInTheDocument();
    expect(within(table).getByText("OK")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Issue 1 offer to 1 person" })).toBeEnabled();
  });

  it("flags a typo domain and asks the user to tick that they checked the row", async () => {
    const user = userEvent.setup();
    render(<BulkCsvOfferForm />);
    await pasteCsv(user, [TYPO_ROW]);

    expect(await screen.findByText(/Possible typo domain/)).toBeInTheDocument();
    expect(screen.getByRole("checkbox", { name: "I've checked this" })).not.toBeChecked();
  });

  it("blocks submission when a row is shifted and tells the user to fix it", async () => {
    const user = userEvent.setup();
    render(<BulkCsvOfferForm />);
    await pasteCsv(user, [CLEAN_ROW, SHIFTED_ROW]);

    expect(await screen.findByText("Fix row")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Issue 2 offers to 2 people" })).toBeDisabled();
  });

  it("sends the CSV text and the checked row numbers", async () => {
    bulkMock.mockResolvedValue({ ok: true, data: { batchId: "batch-1" } });
    const user = userEvent.setup();
    render(<BulkCsvOfferForm />);
    await pasteCsv(user, [CLEAN_ROW, TYPO_ROW]);
    await user.click(await screen.findByRole("checkbox", { name: "I've checked this" }));
    await user.click(screen.getByRole("button", { name: "Issue 2 offers to 2 people" }));

    await waitFor(() => expect(bulkMock).toHaveBeenCalledTimes(1));
    const payload = bulkMock.mock.calls[0][1];
    expect(payload.get("csvText")).toContain("riya.verma@inbox.example");
    expect(payload.getAll("checkedRow")).toEqual(["3"]);
  });

  it("announces a server error", async () => {
    bulkMock.mockResolvedValue({
      ok: false,
      error: { code: "UNCHECKED_ROWS", message: "Confirm every flagged row before sending." },
    });
    const user = userEvent.setup();
    render(<BulkCsvOfferForm />);
    await pasteCsv(user, [CLEAN_ROW]);
    await user.click(await screen.findByRole("button", { name: "Issue 1 offer to 1 person" }));

    expect(await screen.findByRole("alert")).toHaveTextContent("Confirm every flagged row before sending.");
  });

  it("shows a blocking error for a CSV with no data rows", async () => {
    const user = userEvent.setup();
    render(<BulkCsvOfferForm />);
    await pasteCsv(user, []);

    expect(await screen.findByRole("alert")).toHaveTextContent("The CSV file has no data rows.");
    expect(screen.queryByRole("table")).not.toBeInTheDocument();
  });
});
