// @vitest-environment jsdom
import "@testing-library/jest-dom/vitest";
import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { EmptyPrintState } from "@/components/EmptyPrintState";
import { OfferPrint } from "@/components/OfferPrint";
import { PrintLoader } from "@/components/PrintLoader";

describe("PrintLoader", () => {
  it("announces the current step politely to screen readers", () => {
    render(<PrintLoader step="Reading the letter" />);
    const status = screen.getByRole("status");
    expect(status).toHaveAttribute("aria-live", "polite");
    expect(status).toHaveTextContent("Reading the letter");
  });

  it("hides the decorative drawing from assistive tech and scales with size", () => {
    const { container, rerender } = render(<PrintLoader step="Checking" size="lg" />);
    const large = container.querySelector("svg");
    expect(large).toHaveAttribute("aria-hidden", "true");
    expect(large).toHaveAttribute("width", "140");

    rerender(<PrintLoader step="Checking" size="sm" />);
    expect(container.querySelector("svg")).toHaveAttribute("width", "48");
  });

  it("draws a different mark for a different seed", () => {
    const first = render(<PrintLoader step="a" seed="seed-one" />);
    const firstPaths = Array.from(first.container.querySelectorAll("path")).map((p) => p.getAttribute("d"));
    first.unmount();
    const second = render(<PrintLoader step="a" seed="seed-two" />);
    const secondPaths = Array.from(second.container.querySelectorAll("path")).map((p) => p.getAttribute("d"));
    expect(firstPaths.length).toBeGreaterThan(0);
    expect(secondPaths).not.toEqual(firstPaths);
  });
});

describe("EmptyPrintState", () => {
  it("shows the title, the explanation and a link to the next action", () => {
    render(
      <EmptyPrintState
        title="No offers yet"
        description="Upload a letter you received."
        ctaLabel="Upload a letter"
        ctaHref="/candidate/upload"
      />,
    );
    expect(screen.getByRole("heading", { name: "No offers yet" })).toBeInTheDocument();
    expect(screen.getByText("Upload a letter you received.")).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Upload a letter" })).toHaveAttribute("href", "/candidate/upload");
  });

  it("renders no link unless both label and href are given", () => {
    const { rerender } = render(<EmptyPrintState title="Nothing" description="Empty." ctaLabel="Go" />);
    expect(screen.queryByRole("link")).not.toBeInTheDocument();
    rerender(<EmptyPrintState title="Nothing" description="Empty." ctaHref="/x" />);
    expect(screen.queryByRole("link")).not.toBeInTheDocument();
  });
});

describe("OfferPrint", () => {
  it("pairs the status colour with a text badge and an accessible name", () => {
    render(<OfferPrint seed="abc" code="OP-2026-000042" status="Rejected" />);
    expect(screen.getByRole("img", { name: "Offer print for OP-2026-000042, Rejected" })).toBeInTheDocument();
    expect(screen.getByText("Rejected")).toBeInTheDocument();
  });

  it("strikes through a rejected print and dashes a pending one", () => {
    const rejected = render(<OfferPrint seed="abc" code="C1" status="Rejected" />);
    expect(rejected.container.querySelector("line")).not.toBeNull();
    rejected.unmount();

    const pending = render(<OfferPrint seed="abc" code="C2" status="Pending Verification" />);
    expect(pending.container.querySelector("line")).toBeNull();
    expect(pending.container.querySelector("path")).toHaveAttribute("stroke-dasharray", "5 5");
  });

  it("uses different badge glyphs for verified and withdrawn offers", () => {
    const verified = render(<OfferPrint seed="abc" code="C3" status="Verified" />);
    expect(verified.container.textContent).toContain("●");
    verified.unmount();
    const withdrawn = render(<OfferPrint seed="abc" code="C4" status="Withdrawn" />);
    expect(withdrawn.container.textContent).toContain("○");
  });
});
