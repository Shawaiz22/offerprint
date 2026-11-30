// @vitest-environment jsdom
import "@testing-library/jest-dom/vitest";
import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { ClaimProofForm } from "@/components/org/ClaimProofForm";
import { submitClaimProofAction } from "@/server/actions/org/claim-proof";

vi.mock("@/server/actions/org/claim-proof", () => ({ submitClaimProofAction: vi.fn() }));

const submitMock = vi.mocked(submitClaimProofAction);

function renderForm() {
  return render(<ClaimProofForm claimId="claim-1" domain="nimbusledger.example" orgName="Nimbus Ledger" dnsToken="tok123" />);
}

describe("ClaimProofForm", () => {
  beforeEach(() => submitMock.mockReset());

  it("prefills the legal name and website from the organization", () => {
    renderForm();
    expect(screen.getByLabelText("Legal name")).toHaveValue("Nimbus Ledger");
    expect(screen.getByLabelText("Official website (must be on nimbusledger.example)")).toHaveValue(
      "https://nimbusledger.example",
    );
  });

  it("shows the DNS record first and the letter upload after switching", async () => {
    const user = userEvent.setup();
    renderForm();

    expect(screen.getByText("Host: _offerprint.nimbusledger.example")).toBeInTheDocument();
    expect(screen.getByText("Value: offerprint-verify=tok123")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Check DNS and submit" })).toBeInTheDocument();
    expect(screen.queryByLabelText("Signed authorization letter")).not.toBeInTheDocument();

    await user.click(screen.getByRole("button", { name: "Upload authorization letter" }));

    expect(screen.getByLabelText("Signed authorization letter")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Upload authorization letter" })).toHaveAttribute("aria-pressed", "true");
    expect(screen.getByRole("button", { name: "Verify with DNS TXT" })).toHaveAttribute("aria-pressed", "false");
    expect(screen.getByRole("button", { name: "Submit for review" })).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Download letter template (PDF)" })).toHaveAttribute(
      "href",
      "/api/org/auth-letter-template?domain=nimbusledger.example&org=Nimbus%20Ledger",
    );
  });

  it("submits the claim id, proof mode and registration details", async () => {
    submitMock.mockResolvedValue({ ok: true, data: { message: "Claim submitted." } });
    const user = userEvent.setup();
    renderForm();

    await user.selectOptions(screen.getByLabelText("Registration type"), "gstin");
    await user.type(screen.getByLabelText("CIN / LLPIN / GSTIN"), "29AAACB1234F1Z5");
    await user.type(screen.getByLabelText("Registered address"), "12 Lake Road, Pune");
    await user.click(screen.getByRole("button", { name: "Check DNS and submit" }));

    await waitFor(() => expect(submitMock).toHaveBeenCalledTimes(1));
    const payload = submitMock.mock.calls[0][1];
    expect(payload.get("claimId")).toBe("claim-1");
    expect(payload.get("mode")).toBe("dns");
    expect(payload.get("registrationKind")).toBe("gstin");
    expect(payload.get("registrationId")).toBe("29AAACB1234F1Z5");
    expect(await screen.findByRole("status")).toHaveTextContent("Claim submitted.");
  });

  it("links a server error to the registration id field", async () => {
    submitMock.mockResolvedValue({
      ok: false,
      error: { code: "VALIDATION_ERROR", message: "Enter a valid registration number.", field: "registrationId" },
    });
    const user = userEvent.setup();
    renderForm();
    await user.type(screen.getByLabelText("CIN / LLPIN / GSTIN"), "bad");
    await user.type(screen.getByLabelText("Registered address"), "12 Lake Road, Pune");
    await user.click(screen.getByRole("button", { name: "Check DNS and submit" }));

    const alert = await screen.findByRole("alert");
    expect(screen.getByLabelText("CIN / LLPIN / GSTIN")).toHaveAttribute("aria-describedby", alert.id);
  });
});
