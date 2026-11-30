// @vitest-environment jsdom
import "@testing-library/jest-dom/vitest";
import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { RegisterCompanyForm } from "@/components/auth/RegisterCompanyForm";
import { startSignupAction, verifySignupOtpAction } from "@/server/actions/auth/signup";

vi.mock("@/server/actions/auth/signup", () => ({
  startSignupAction: vi.fn(),
  verifySignupOtpAction: vi.fn(),
}));

const startMock = vi.mocked(startSignupAction);
const verifyMock = vi.mocked(verifySignupOtpAction);

async function fillOrgForm(user: ReturnType<typeof userEvent.setup>) {
  await user.selectOptions(screen.getByLabelText("Organization type"), "agency");
  await user.type(screen.getByLabelText("Organization name"), "BrightPath Staffing");
  await user.type(screen.getByLabelText("Your full name"), "Vikram Nair");
  await user.type(screen.getByLabelText(/^Work email/), "vikram@brightpathstaffing.example");
  await user.type(screen.getByLabelText("Phone number"), "+919000000006");
  await user.type(screen.getByLabelText("Designation"), "Director");
  await user.type(screen.getByLabelText("Password"), "correct-horse-battery");
}

describe("RegisterCompanyForm", () => {
  beforeEach(() => {
    startMock.mockReset();
    verifyMock.mockReset();
  });

  it("requires every organization field and defaults the type to company", () => {
    render(<RegisterCompanyForm />);
    expect(screen.getByLabelText("Organization type")).toHaveValue("company");
    for (const label of ["Organization name", "Your full name", "Phone number", "Designation", "Password"]) {
      expect(screen.getByLabelText(label)).toBeRequired();
    }
  });

  it("submits the organization details with the org flow", async () => {
    startMock.mockResolvedValue({ ok: true, data: { message: "Code sent.", email: "vikram@brightpathstaffing.example" } });
    const user = userEvent.setup();
    render(<RegisterCompanyForm />);
    await fillOrgForm(user);

    await user.click(screen.getByRole("button", { name: "Send verification code" }));

    await waitFor(() => expect(startMock).toHaveBeenCalledTimes(1));
    const payload = startMock.mock.calls[0][1];
    expect(payload.get("flow")).toBe("org");
    expect(payload.get("orgType")).toBe("agency");
    expect(payload.get("orgDisplayName")).toBe("BrightPath Staffing");
    expect(await screen.findByLabelText("6-digit code")).toBeInTheDocument();
  });

  it("links a field error to the organization name input", async () => {
    startMock.mockResolvedValue({
      ok: false,
      error: { code: "VALIDATION_ERROR", message: "Enter the organization name.", field: "orgDisplayName" },
    });
    const user = userEvent.setup();
    render(<RegisterCompanyForm />);
    await fillOrgForm(user);
    await user.click(screen.getByRole("button", { name: "Send verification code" }));

    const alert = await screen.findByRole("alert");
    expect(alert).toHaveTextContent("Enter the organization name.");
    expect(screen.getByLabelText("Organization name")).toHaveAttribute("aria-describedby", alert.id);
    expect(screen.getByLabelText("Organization name")).toHaveAttribute("aria-invalid", "true");
  });

  it("links an organization type error to the select", async () => {
    startMock.mockResolvedValue({
      ok: false,
      error: { code: "VALIDATION_ERROR", message: "Choose an organization type.", field: "orgType" },
    });
    const user = userEvent.setup();
    render(<RegisterCompanyForm />);
    await fillOrgForm(user);
    await user.click(screen.getByRole("button", { name: "Send verification code" }));

    const alert = await screen.findByRole("alert");
    expect(screen.getByLabelText("Organization type")).toHaveAttribute("aria-describedby", alert.id);
  });

  it("ends with a link to log in and submit proof after the code is verified", async () => {
    startMock.mockResolvedValue({ ok: true, data: { message: "Code sent.", email: "vikram@brightpathstaffing.example" } });
    verifyMock.mockResolvedValue({ ok: true, data: { message: "Account created.", redirectTo: "/login?next=/org/claim/1" } });
    const user = userEvent.setup();
    render(<RegisterCompanyForm />);
    await fillOrgForm(user);
    await user.click(screen.getByRole("button", { name: "Send verification code" }));
    await user.type(await screen.findByLabelText("6-digit code"), "654321");
    await user.click(screen.getByRole("button", { name: "Verify email and continue" }));

    expect(await screen.findByRole("link", { name: "Log in to submit proof" })).toHaveAttribute(
      "href",
      "/login?next=/org/claim/1",
    );
    expect(verifyMock.mock.calls[0][1].get("otp")).toBe("654321");
  });
});
