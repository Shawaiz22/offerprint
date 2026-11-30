// @vitest-environment jsdom
import "@testing-library/jest-dom/vitest";
import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { SignupForm } from "@/components/auth/SignupForm";
import { startSignupAction, verifySignupOtpAction } from "@/server/actions/auth/signup";

vi.mock("@/server/actions/auth/signup", () => ({
  startSignupAction: vi.fn(),
  verifySignupOtpAction: vi.fn(),
}));

const startMock = vi.mocked(startSignupAction);
const verifyMock = vi.mocked(verifySignupOtpAction);

async function fillCandidateForm(user: ReturnType<typeof userEvent.setup>) {
  await user.type(screen.getByLabelText("Full name"), "Riya Verma");
  await user.type(screen.getByLabelText("Personal email"), "riya@inbox.example");
  await user.type(screen.getByLabelText("Phone number"), "+919000000007");
  await user.type(screen.getByLabelText("Password"), "correct-horse-battery");
}

describe("SignupForm", () => {
  beforeEach(() => {
    startMock.mockReset();
    verifyMock.mockReset();
  });

  it("switches fields when the user says they hire for a company", async () => {
    const user = userEvent.setup();
    render(<SignupForm />);

    expect(screen.queryByLabelText("Role or designation")).not.toBeInTheDocument();
    expect(screen.getByRole("button", { name: "I'm looking at offers" })).toHaveAttribute("aria-pressed", "true");

    await user.click(screen.getByRole("button", { name: "I hire for a company" }));

    expect(screen.getByLabelText("Role or designation")).toBeRequired();
    expect(screen.getByLabelText("Work email")).toBeInTheDocument();
    expect(screen.queryByLabelText("Personal email")).not.toBeInTheDocument();
  });

  it("submits the entered details with the chosen flow", async () => {
    startMock.mockResolvedValue({ ok: true, data: { message: "Code sent.", email: "riya@inbox.example" } });
    const user = userEvent.setup();
    render(<SignupForm />);
    await fillCandidateForm(user);

    await user.click(screen.getByRole("button", { name: "Send verification code" }));

    await waitFor(() => expect(startMock).toHaveBeenCalledTimes(1));
    const payload = startMock.mock.calls[0][1];
    expect(payload.get("flow")).toBe("candidate");
    expect(payload.get("email")).toBe("riya@inbox.example");
    expect(payload.get("name")).toBe("Riya Verma");
    expect(await screen.findByLabelText("6-digit code")).toBeInTheDocument();
  });

  it("links a field error to the input through aria-describedby", async () => {
    startMock.mockResolvedValue({
      ok: false,
      error: { code: "VALIDATION_ERROR", message: "Enter a valid email address.", field: "email" },
    });
    const user = userEvent.setup();
    render(<SignupForm />);
    await fillCandidateForm(user);

    await user.click(screen.getByRole("button", { name: "Send verification code" }));

    const alert = await screen.findByRole("alert");
    expect(alert).toHaveTextContent("Enter a valid email address.");
    const email = screen.getByLabelText("Personal email");
    expect(email).toHaveAttribute("aria-invalid", "true");
    expect(email).toHaveAttribute("aria-describedby", alert.id);
    expect(screen.getByLabelText("Full name")).not.toHaveAttribute("aria-invalid");
  });

  it("disables the button and says what is happening while the code is sent", async () => {
    let finish: (value: Awaited<ReturnType<typeof startSignupAction>>) => void = () => undefined;
    startMock.mockReturnValue(new Promise((resolve) => (finish = resolve)));
    const user = userEvent.setup();
    render(<SignupForm />);
    await fillCandidateForm(user);

    await user.click(screen.getByRole("button", { name: "Send verification code" }));

    const pending = await screen.findByRole("button", { name: "Sending code..." });
    expect(pending).toBeDisabled();
    finish({ ok: false, error: { code: "X", message: "Try again." } });
    expect(await screen.findByRole("button", { name: "Send verification code" })).toBeEnabled();
  });

  it("verifies the code and shows the waiting-request count with a login link", async () => {
    startMock.mockResolvedValue({
      ok: true,
      data: { message: "Code sent.", email: "riya@inbox.example", collegeWarning: "College emails can expire." },
    });
    verifyMock.mockResolvedValue({
      ok: true,
      data: {
        message: "Account created.",
        redirectTo: "/login",
        showRegisterOrgLink: true,
        waitingVerificationCount: 2,
      },
    });
    const user = userEvent.setup();
    render(<SignupForm />);
    await fillCandidateForm(user);
    await user.click(screen.getByRole("button", { name: "Send verification code" }));

    expect(await screen.findByRole("note")).toHaveTextContent("College emails can expire.");
    await user.type(screen.getByLabelText("6-digit code"), "123456");
    await user.click(screen.getByRole("button", { name: "Verify email and create account" }));

    await waitFor(() => expect(verifyMock).toHaveBeenCalledTimes(1));
    const payload = verifyMock.mock.calls[0][1];
    expect(payload.get("otp")).toBe("123456");
    expect(payload.get("email")).toBe("riya@inbox.example");
    expect(await screen.findByText("2 verification requests are waiting for your domain.")).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Continue to log in" })).toHaveAttribute("href", "/login");
    expect(screen.getByRole("link", { name: "Register your company" })).toHaveAttribute("href", "/register-company");
  });

  it("links a wrong-code error to the code input", async () => {
    startMock.mockResolvedValue({ ok: true, data: { message: "Code sent.", email: "riya@inbox.example" } });
    verifyMock.mockResolvedValue({
      ok: false,
      error: { code: "OTP_INVALID", message: "That code is not right.", field: "otp" },
    });
    const user = userEvent.setup();
    render(<SignupForm />);
    await fillCandidateForm(user);
    await user.click(screen.getByRole("button", { name: "Send verification code" }));
    await user.type(await screen.findByLabelText("6-digit code"), "000000");
    await user.click(screen.getByRole("button", { name: "Verify email and create account" }));

    const alert = await screen.findByRole("alert");
    expect(alert).toHaveTextContent("That code is not right.");
    expect(screen.getByLabelText("6-digit code")).toHaveAttribute("aria-describedby", alert.id);
  });
});
