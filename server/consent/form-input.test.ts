import { describe, expect, it } from "vitest";
import { CONSENT_DEFAULT_DAYS, CONSENT_MAX_DAYS } from "@/lib/constants";
import { readConsentDays, readConsentFields } from "./form-input";

function form(entries: Array<[string, string]>): FormData {
  const data = new FormData();
  for (const [k, v] of entries) data.append(k, v);
  return data;
}

describe("readConsentFields", () => {
  it("keeps known fields in order and drops unknown names", () => {
    expect(
      readConsentFields(form([["fields", "annual_ctc"], ["fields", "passwordHash"], ["fields", "role"]])),
    ).toEqual(["annual_ctc", "role"]);
  });

  it("returns an empty list when none are sent", () => {
    expect(readConsentFields(form([]))).toEqual([]);
  });
});

describe("readConsentDays", () => {
  it("defaults when missing or not a number", () => {
    expect(readConsentDays(form([]))).toBe(CONSENT_DEFAULT_DAYS);
    expect(readConsentDays(form([["days", "soon"]]))).toBe(CONSENT_DEFAULT_DAYS);
  });

  it("clamps to between 1 day and the maximum", () => {
    expect(readConsentDays(form([["days", "0"]]))).toBe(1);
    expect(readConsentDays(form([["days", "-4"]]))).toBe(1);
    expect(readConsentDays(form([["days", "9999"]]))).toBe(CONSENT_MAX_DAYS);
    expect(readConsentDays(form([["days", "14"]]))).toBe(14);
  });
});
