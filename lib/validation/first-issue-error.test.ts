import { describe, expect, it } from "vitest";
import { z, ZodError } from "zod";
import { firstIssueFailure } from "./first-issue-error";

describe("firstIssueFailure", () => {
  it("uses the first issue message and its top-level field", () => {
    const result = z.object({ name: z.string().min(2, "Enter your name."), age: z.number() }).safeParse({
      name: "a",
      age: "x",
    });
    if (result.success) throw new Error("expected failure");
    expect(firstIssueFailure(result.error, "fallback")).toEqual({
      ok: false,
      error: { code: "VALIDATION_ERROR", message: "Enter your name.", field: "name" },
    });
  });

  it("leaves field undefined for root-level issues", () => {
    const result = z.string().min(3, "Too short.").safeParse("a");
    if (result.success) throw new Error("expected failure");
    const failure = firstIssueFailure(result.error, "fallback");
    expect(failure.error.message).toBe("Too short.");
    expect(failure.error.field).toBeUndefined();
  });

  it("uses the fallback message when there are no issues", () => {
    const failure = firstIssueFailure(new ZodError([]), "Check the form.");
    expect(failure.error).toEqual({ code: "VALIDATION_ERROR", message: "Check the form.", field: undefined });
  });

  it("stringifies numeric path segments", () => {
    const result = z.array(z.string()).safeParse([1]);
    if (result.success) throw new Error("expected failure");
    expect(firstIssueFailure(result.error, "x").error.field).toBe("0");
  });
});
