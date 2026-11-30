// @vitest-environment jsdom
import "@testing-library/jest-dom/vitest";
import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { SingleOfferForm } from "@/components/hr/SingleOfferForm";
import { formatInr } from "@/lib/format";
import { issueSingleOfferAction } from "@/server/actions/offers-issue";

vi.mock("@/server/actions/offers-issue", () => ({
  issueSingleOfferAction: vi.fn(),
  issueBulkBatchAction: vi.fn(),
}));

const issueMock = vi.mocked(issueSingleOfferAction);

async function fillOffer(user: ReturnType<typeof userEvent.setup>) {
  await user.type(screen.getByLabelText("Candidate name"), "Riya Verma");
  await user.type(screen.getByLabelText("Candidate email"), "riya@inbox.example");
  await user.type(screen.getByLabelText("Role"), "Software Engineer");
  await user.type(screen.getByLabelText("Annual CTC (rupees)"), "950000");
  await user.type(screen.getByLabelText("Annual fixed (rupees)"), "850000");
}

describe("SingleOfferForm", () => {
  beforeEach(() => issueMock.mockReset());

  it("shows the review step with the typed values and the undo window", async () => {
    const user = userEvent.setup();
    render(<SingleOfferForm undoWindowMinutes={10} />);
    await fillOffer(user);

    expect(screen.queryByText("Review before issuing")).not.toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Review offer" }));

    expect(screen.getByText("Review before issuing")).toBeInTheDocument();
    expect(screen.getByText("Riya Verma")).toBeInTheDocument();
    expect(screen.getByText(/riya@inbox.example/)).toBeInTheDocument();
    expect(screen.getByText(formatInr(950000))).toBeInTheDocument();
    expect(screen.getByText("Email goes out after your 10-minute undo window.")).toBeInTheDocument();
  });

  it("returns to editing without losing what was typed", async () => {
    const user = userEvent.setup();
    render(<SingleOfferForm undoWindowMinutes={10} />);
    await fillOffer(user);
    await user.click(screen.getByRole("button", { name: "Review offer" }));
    await user.click(screen.getByRole("button", { name: "Edit" }));

    expect(screen.getByRole("button", { name: "Review offer" })).toBeInTheDocument();
    expect(screen.getByLabelText("Candidate name")).toHaveValue("Riya Verma");
  });

  it("submits the offer fields from the review step", async () => {
    issueMock.mockResolvedValue({ ok: true, data: { batchId: "batch-1" } });
    const user = userEvent.setup();
    render(<SingleOfferForm undoWindowMinutes={10} />);
    await fillOffer(user);
    await user.click(screen.getByRole("button", { name: "Review offer" }));
    await user.click(screen.getByRole("button", { name: "Issue offer" }));

    await waitFor(() => expect(issueMock).toHaveBeenCalledTimes(1));
    const payload = issueMock.mock.calls[0][1];
    expect(payload.get("candidateEmail")).toBe("riya@inbox.example");
    expect(payload.get("annualCtc")).toBe("950000");
    expect(payload.get("annualVariable")).toBe("0");
  });

  it("links a server error to the field it names", async () => {
    issueMock.mockResolvedValue({
      ok: false,
      error: { code: "VALIDATION_ERROR", message: "Annual fixed cannot be more than CTC.", field: "annualFixed" },
    });
    const user = userEvent.setup();
    render(<SingleOfferForm undoWindowMinutes={10} />);
    await fillOffer(user);
    await user.click(screen.getByRole("button", { name: "Review offer" }));
    await user.click(screen.getByRole("button", { name: "Issue offer" }));

    const alert = await screen.findByRole("alert");
    expect(alert).toHaveTextContent("Annual fixed cannot be more than CTC.");
    expect(screen.getByLabelText("Annual fixed (rupees)")).toHaveAttribute("aria-describedby", alert.id);
    expect(screen.getByLabelText("Annual CTC (rupees)")).not.toHaveAttribute("aria-describedby");
  });

  it("disables the issue button while the offer is being issued", async () => {
    let finish: () => void = () => undefined;
    issueMock.mockReturnValue(new Promise((resolve) => (finish = () => resolve({ ok: true, data: { batchId: "b" } }))));
    const user = userEvent.setup();
    render(<SingleOfferForm undoWindowMinutes={5} />);
    await fillOffer(user);
    await user.click(screen.getByRole("button", { name: "Review offer" }));
    await user.click(screen.getByRole("button", { name: "Issue offer" }));

    expect(await screen.findByRole("button", { name: "Issuing..." })).toBeDisabled();
    finish();
    await waitFor(() => expect(screen.getByRole("button", { name: "Issue offer" })).toBeEnabled());
  });
});
