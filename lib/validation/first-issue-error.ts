import type { ZodError } from "zod";

export interface ValidationFailure {
  ok: false;
  error: { code: "VALIDATION_ERROR"; message: string; field?: string };
}

/** Turns the first zod issue into the standard action failure so forms can show it next to the field. */
export function firstIssueFailure(error: ZodError, fallbackMessage: string): ValidationFailure {
  const first = error.issues[0];
  const field = first?.path[0];
  return {
    ok: false,
    error: {
      code: "VALIDATION_ERROR",
      message: first?.message ?? fallbackMessage,
      field: field === undefined ? undefined : String(field),
    },
  };
}
