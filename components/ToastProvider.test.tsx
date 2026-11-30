// @vitest-environment jsdom
import "@testing-library/jest-dom/vitest";
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it } from "vitest";
import { ToastProvider, useActionToast, useToast } from "@/components/ToastProvider";

type State = Parameters<typeof useActionToast>[0];

function Probe({ state, successMessage }: { state: State; successMessage?: string }) {
  useActionToast(state, successMessage);
  return null;
}

function Trigger() {
  const { showToast } = useToast();
  return (
    <button type="button" onClick={() => showToast({ kind: "info", message: "Saved a draft." })}>
      Notify
    </button>
  );
}

describe("ToastProvider", () => {
  it("shows a toast in a polite live region and lets the user dismiss it", async () => {
    const user = userEvent.setup();
    render(
      <ToastProvider>
        <Trigger />
      </ToastProvider>,
    );

    await user.click(screen.getByRole("button", { name: "Notify" }));
    expect(screen.getByRole("status")).toHaveTextContent("Saved a draft.");

    await user.click(screen.getByRole("button", { name: "Dismiss notification" }));
    expect(screen.queryByText("Saved a draft.")).not.toBeInTheDocument();
  });

  it("announces failed actions as alerts", () => {
    render(
      <ToastProvider>
        <Probe state={{ ok: false, error: { message: "Could not save." } }} />
      </ToastProvider>,
    );
    expect(screen.getByRole("alert")).toHaveTextContent("Could not save.");
  });

  it("uses the success message given, or the message inside the result data", () => {
    const { unmount } = render(
      <ToastProvider>
        <Probe state={{ ok: true, data: { message: "From the server." } }} />
      </ToastProvider>,
    );
    expect(screen.getByRole("status")).toHaveTextContent("From the server.");
    unmount();

    render(
      <ToastProvider>
        <Probe state={{ ok: true, data: { message: "From the server." } }} successMessage="Account verified" />
      </ToastProvider>,
    );
    expect(screen.getByRole("status")).toHaveTextContent("Account verified");
  });

  it("stays silent for a success with no message", () => {
    render(
      <ToastProvider>
        <Probe state={{ ok: true, data: null }} />
      </ToastProvider>,
    );
    expect(screen.queryByRole("status")).not.toBeInTheDocument();
  });
});
