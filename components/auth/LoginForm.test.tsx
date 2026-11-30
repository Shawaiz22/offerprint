// @vitest-environment jsdom
import "@testing-library/jest-dom/vitest";
import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { LoginForm } from "@/components/auth/LoginForm";
import { loginAction } from "@/server/actions/auth/session";

vi.mock("@/server/actions/auth/session", () => ({ loginAction: vi.fn() }));

const loginMock = vi.mocked(loginAction);

describe("LoginForm", () => {
  beforeEach(() => loginMock.mockReset());

  it("labels both fields and offers the reset link", () => {
    render(<LoginForm />);
    expect(screen.getByLabelText("Email address")).toHaveAttribute("type", "email");
    expect(screen.getByLabelText("Password")).toHaveAttribute("type", "password");
    expect(screen.getByRole("link", { name: "Forgot password?" })).toHaveAttribute("href", "/reset-password");
  });

  it("sends the entered credentials and the return path", async () => {
    loginMock.mockResolvedValue({ ok: true, data: null });
    const user = userEvent.setup();
    render(<LoginForm nextPath="/candidate" />);

    await user.type(screen.getByLabelText("Email address"), "riya@inbox.example");
    await user.type(screen.getByLabelText("Password"), "a-long-password");
    await user.click(screen.getByRole("button", { name: "Log in" }));

    await waitFor(() => expect(loginMock).toHaveBeenCalledTimes(1));
    const payload = loginMock.mock.calls[0][1];
    expect(payload.get("email")).toBe("riya@inbox.example");
    expect(payload.get("password")).toBe("a-long-password");
    expect(payload.get("next")).toBe("/candidate");
  });

  it("omits the return path when none is given", async () => {
    loginMock.mockResolvedValue({ ok: true, data: null });
    const user = userEvent.setup();
    render(<LoginForm />);
    await user.type(screen.getByLabelText("Email address"), "riya@inbox.example");
    await user.type(screen.getByLabelText("Password"), "a-long-password");
    await user.click(screen.getByRole("button", { name: "Log in" }));

    await waitFor(() => expect(loginMock).toHaveBeenCalled());
    expect(loginMock.mock.calls[0][1].has("next")).toBe(false);
  });

  it("announces a failed login and ties it to the email field", async () => {
    loginMock.mockResolvedValue({
      ok: false,
      error: { code: "INVALID_CREDENTIALS", message: "Email or password is not right.", field: "email" },
    });
    const user = userEvent.setup();
    render(<LoginForm />);
    await user.type(screen.getByLabelText("Email address"), "riya@inbox.example");
    await user.type(screen.getByLabelText("Password"), "wrong-password");
    await user.click(screen.getByRole("button", { name: "Log in" }));

    const alert = await screen.findByRole("alert");
    expect(alert).toHaveTextContent("Email or password is not right.");
    expect(screen.getByLabelText("Email address")).toHaveAttribute("aria-describedby", alert.id);
    expect(screen.getByLabelText("Password")).not.toHaveAttribute("aria-describedby");
  });

  it("shows a pending label and disables the button while logging in", async () => {
    let finish: () => void = () => undefined;
    loginMock.mockReturnValue(new Promise((resolve) => (finish = () => resolve({ ok: true, data: null }))));
    const user = userEvent.setup();
    render(<LoginForm />);
    await user.type(screen.getByLabelText("Email address"), "riya@inbox.example");
    await user.type(screen.getByLabelText("Password"), "a-long-password");
    await user.click(screen.getByRole("button", { name: "Log in" }));

    expect(await screen.findByRole("button", { name: "Logging in..." })).toBeDisabled();
    finish();
    expect(await screen.findByRole("button", { name: "Log in" })).toBeEnabled();
  });
});
