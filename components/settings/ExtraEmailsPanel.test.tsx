// @vitest-environment jsdom
import "@testing-library/jest-dom/vitest";
import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { ExtraEmailsPanel } from "@/components/settings/ExtraEmailsPanel";
import {
  removeExtraEmailAction,
  sendExtraEmailOtpAction,
  verifyExtraEmailOtpAction,
} from "@/server/actions/auth/extra-email";

vi.mock("@/server/actions/auth/extra-email", () => ({
  removeExtraEmailAction: vi.fn(),
  sendExtraEmailOtpAction: vi.fn(),
  verifyExtraEmailOtpAction: vi.fn(),
}));

const sendMock = vi.mocked(sendExtraEmailOtpAction);
const verifyMock = vi.mocked(verifyExtraEmailOtpAction);
const removeMock = vi.mocked(removeExtraEmailAction);

const EMAILS = [
  { id: "e1", email: "riya@inbox.example", kind: "personal", isPrimary: true },
  { id: "e2", email: "riya@riverbendit.example", kind: "college", isPrimary: false },
];

describe("ExtraEmailsPanel", () => {
  beforeEach(() => {
    sendMock.mockReset();
    verifyMock.mockReset();
    removeMock.mockReset();
  });

  it("lists linked emails and offers removal only for non-primary ones", () => {
    render(<ExtraEmailsPanel emails={EMAILS} />);
    const items = screen.getAllByRole("listitem");
    expect(within(items[0]).getByText("Primary login email")).toBeInTheDocument();
    expect(within(items[0]).queryByRole("button", { name: "Remove" })).not.toBeInTheDocument();
    expect(within(items[1]).getByText("Verified college email")).toBeInTheDocument();
    expect(within(items[1]).getByRole("button", { name: "Remove" })).toBeInTheDocument();
  });

  it("removes the chosen email by id", async () => {
    removeMock.mockResolvedValue({ ok: true, data: null });
    const user = userEvent.setup();
    render(<ExtraEmailsPanel emails={EMAILS} />);
    await user.click(screen.getByRole("button", { name: "Remove" }));

    await waitFor(() => expect(removeMock).toHaveBeenCalledTimes(1));
    expect(removeMock.mock.calls[0][0].get("emailId")).toBe("e2");
  });

  it("walks through sending a code and verifying it", async () => {
    sendMock.mockResolvedValue({ ok: true, data: { email: "riya@college.ac.in", message: "Code sent." } });
    verifyMock.mockResolvedValue({
      ok: true,
      data: { message: "Email linked.", collegeNotice: "Your placement cell can now see your offer statuses." },
    });
    const user = userEvent.setup();
    render(<ExtraEmailsPanel emails={EMAILS} />);

    await user.type(screen.getByLabelText("Email address"), "riya@college.ac.in");
    await user.click(screen.getByRole("button", { name: "Send verification code" }));
    expect(sendMock.mock.calls[0][1].get("email")).toBe("riya@college.ac.in");

    await user.type(await screen.findByLabelText("6-digit code"), "123456");
    await user.click(screen.getByRole("button", { name: "Verify email" }));

    expect(await screen.findByText("Email linked.")).toBeInTheDocument();
    expect(screen.getByRole("note")).toHaveTextContent("Your placement cell can now see your offer statuses.");
    expect(verifyMock.mock.calls[0][1].get("otp")).toBe("123456");
    expect(verifyMock.mock.calls[0][1].get("email")).toBe("riya@college.ac.in");
  });

  it("links a send error to the email field", async () => {
    sendMock.mockResolvedValue({
      ok: false,
      error: { code: "VALIDATION_ERROR", message: "Enter a valid email.", field: "email" },
    });
    const user = userEvent.setup();
    render(<ExtraEmailsPanel emails={EMAILS} />);
    await user.type(screen.getByLabelText("Email address"), "riya@college.ac.in");
    await user.click(screen.getByRole("button", { name: "Send verification code" }));

    const alert = await screen.findByRole("alert");
    expect(screen.getByLabelText("Email address")).toHaveAttribute("aria-describedby", alert.id);
  });
});
