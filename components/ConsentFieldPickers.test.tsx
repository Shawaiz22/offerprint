// @vitest-environment jsdom
import "@testing-library/jest-dom/vitest";
import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { ShareLinkForm } from "@/components/candidate/ShareLinkForm";
import { RequestConsentForm } from "@/components/hr/RequestConsentForm";
import { CONSENT_DEFAULT_DAYS, CONSENT_MAX_DAYS } from "@/lib/constants";
import { CONSENT_FIELDS, CONSENT_FIELD_LABELS } from "@/lib/consent/fields";
import { requestConsentAction } from "@/server/actions/consent-request";
import { createShareLinkAction } from "@/server/actions/share-links";

vi.mock("@/server/actions/share-links", () => ({ createShareLinkAction: vi.fn() }));
vi.mock("@/server/actions/consent-request", () => ({ requestConsentAction: vi.fn() }));

const shareMock = vi.mocked(createShareLinkAction);
const requestMock = vi.mocked(requestConsentAction);

const OFFERS = [
  { id: "offer-1", code: "OP-2026-000001", issuerNameAtIssue: "Nimbus Ledger", role: "Software Engineer" },
  { id: "offer-2", code: "OP-2026-000002", issuerNameAtIssue: "Kestrel Robotics", role: "Embedded Engineer" },
];

describe("ShareLinkForm field picker", () => {
  beforeEach(() => shareMock.mockReset());

  it("offers every consent field and starts with only verification status ticked", () => {
    render(<ShareLinkForm offers={OFFERS} />);
    const group = screen.getByRole("group", { name: "Fields to share" });
    expect(group.querySelectorAll("input[type=checkbox]")).toHaveLength(CONSENT_FIELDS.length);
    for (const field of CONSENT_FIELDS) {
      const box = screen.getByRole("checkbox", { name: CONSENT_FIELD_LABELS[field] });
      if (field === "verification_status") {
        expect(box).toBeChecked();
      } else {
        expect(box).not.toBeChecked();
      }
    }
  });

  it("lists the candidate's offers and the default expiry", () => {
    render(<ShareLinkForm offers={OFFERS} />);
    expect(screen.getByRole("option", { name: "OP-2026-000002 — Kestrel Robotics (Embedded Engineer)" })).toBeInTheDocument();
    const days = screen.getByLabelText(`Expires in (days, max ${CONSENT_MAX_DAYS})`);
    expect(days).toHaveValue(CONSENT_DEFAULT_DAYS);
  });

  it("sends only the fields the candidate ticked", async () => {
    shareMock.mockResolvedValue({ ok: true, data: { shareUrl: "https://offerprint.example/share/abc" } });
    const user = userEvent.setup();
    render(<ShareLinkForm offers={OFFERS} />);

    await user.click(screen.getByRole("checkbox", { name: "Annual CTC" }));
    await user.click(screen.getByRole("checkbox", { name: "Verification status" }));
    await user.selectOptions(screen.getByLabelText("Offer to share"), "offer-2");
    await user.click(screen.getByRole("button", { name: "Create share link" }));

    await waitFor(() => expect(shareMock).toHaveBeenCalledTimes(1));
    const payload = shareMock.mock.calls[0][1];
    expect(payload.getAll("fields")).toEqual(["annual_ctc"]);
    expect(payload.get("offerId")).toBe("offer-2");
    expect(payload.get("days")).toBe(String(CONSENT_DEFAULT_DAYS));
  });

  it("shows the created link with a copy button", async () => {
    shareMock.mockResolvedValue({ ok: true, data: { shareUrl: "https://offerprint.example/share/abc" } });
    const user = userEvent.setup();
    render(<ShareLinkForm offers={OFFERS} />);
    await user.click(screen.getByRole("button", { name: "Create share link" }));

    expect(await screen.findByText("https://offerprint.example/share/abc")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Copy link" })).toBeInTheDocument();
  });

  it("announces a refusal from the server", async () => {
    shareMock.mockResolvedValue({ ok: false, error: { code: "NO_FIELDS", message: "Pick at least one field." } });
    const user = userEvent.setup();
    render(<ShareLinkForm offers={OFFERS} />);
    await user.click(screen.getByRole("button", { name: "Create share link" }));

    expect(await screen.findByRole("alert")).toHaveTextContent("Pick at least one field.");
  });
});

describe("RequestConsentForm field picker", () => {
  beforeEach(() => requestMock.mockReset());

  it("starts with CTC and verification status requested", () => {
    render(<RequestConsentForm />);
    const checked = screen.getAllByRole("checkbox", { checked: true }).map((box) => box.getAttribute("value"));
    expect(checked).toEqual(["annual_ctc", "verification_status"]);
  });

  it("sends the candidate email, purpose and toggled fields", async () => {
    requestMock.mockResolvedValue({ ok: true, data: { message: "Request sent." } });
    const user = userEvent.setup();
    render(<RequestConsentForm />);

    await user.type(screen.getByLabelText("Candidate email"), "riya@inbox.example");
    await user.type(screen.getByLabelText("Purpose (max 200 chars)"), "CTC match");
    await user.click(screen.getByRole("checkbox", { name: "Role" }));
    await user.click(screen.getByRole("checkbox", { name: "Verification status" }));
    await user.click(screen.getByRole("button", { name: "Send consent request" }));

    await waitFor(() => expect(requestMock).toHaveBeenCalledTimes(1));
    const payload = requestMock.mock.calls[0][1];
    expect(payload.get("candidateEmail")).toBe("riya@inbox.example");
    expect(payload.get("purpose")).toBe("CTC match");
    expect(payload.getAll("fields")).toEqual(["role", "annual_ctc"]);
    expect(await screen.findByRole("status")).toHaveTextContent("Request sent.");
  });

  it("disables the button while the request is sent", async () => {
    let finish: () => void = () => undefined;
    requestMock.mockReturnValue(new Promise((resolve) => (finish = () => resolve({ ok: true, data: { message: "Sent." } }))));
    const user = userEvent.setup();
    render(<RequestConsentForm />);
    await user.type(screen.getByLabelText("Candidate email"), "riya@inbox.example");
    await user.type(screen.getByLabelText("Purpose (max 200 chars)"), "CTC match");
    await user.click(screen.getByRole("button", { name: "Send consent request" }));

    expect(await screen.findByRole("button", { name: "Sending..." })).toBeDisabled();
    finish();
    await waitFor(() => expect(screen.getByRole("button", { name: "Send consent request" })).toBeEnabled());
  });
});
