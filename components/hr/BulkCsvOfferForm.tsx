"use client";

import { useActionState, useState, type ChangeEvent } from "react";
import { FormError } from "@/components/forms/TextField";
import { CsvPreviewTable } from "@/components/hr/CsvPreviewTable";
import { useActionToast } from "@/components/ToastProvider";
import { validateOfferBatchCsv, type BatchValidationResult } from "@/lib/offers/validate-batch";
import { issueBulkBatchAction } from "@/server/actions/offers-issue";

function submitLabel(count: number): string {
  return `Issue ${count} offer${count === 1 ? "" : "s"} to ${count} ${count === 1 ? "person" : "people"}`;
}

/** Bulk issuing: load or paste a CSV, review the checked rows, then schedule the batch. */
export function BulkCsvOfferForm() {
  const [csvText, setCsvText] = useState("");
  const [validation, setValidation] = useState<BatchValidationResult | null>(null);
  const [state, action, pending] = useActionState(issueBulkBatchAction, null);
  useActionToast(state, "Offer batch scheduled");

  function updateCsv(text: string) {
    setCsvText(text);
    setValidation(text.trim() ? validateOfferBatchCsv(text) : null);
  }

  function handleFileChange(e: ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => updateCsv(String(reader.result ?? ""));
    reader.readAsText(file);
  }

  return (
    <form action={action} className="space-y-4">
      <input type="hidden" name="csvText" value={csvText} />
      <FormError id="csv-error" error={state && !state.ok ? state.error : null} />

      <div className="flex flex-wrap items-center justify-between gap-2">
        <label htmlFor="csv-file-input" className="block text-[14px] font-medium text-ink">
          Upload CSV (max 200 rows)
        </label>
        <a href="/api/offers/sample-csv" className="text-[14px] text-stamp underline">
          Download sample CSV
        </a>
      </div>
      <input id="csv-file-input" type="file" accept=".csv,text/csv" onChange={handleFileChange} className="block w-full text-[14px]" />

      <div>
        <label htmlFor="csv-paste" className="block text-[14px] font-medium text-ink">
          Or paste CSV rows
        </label>
        <textarea
          id="csv-paste"
          rows={5}
          value={csvText}
          onChange={(e) => updateCsv(e.target.value)}
          placeholder="candidate_name,candidate_email,role,location,annual_ctc,annual_fixed,annual_variable,offer_date,joining_date,expires_on"
          className="mt-1 block w-full rounded-[4px] border border-rule bg-sheet p-3 font-mono text-[12.8px]"
        />
      </div>

      {validation?.blockingError ? (
        <div role="alert" className="rounded-[4px] border border-rejected p-3 text-[14px] text-rejected">
          {validation.blockingError}
        </div>
      ) : null}

      {validation && validation.rows.length > 0 ? (
        <div className="space-y-3">
          <CsvPreviewTable rows={validation.rows} />
          <button
            type="submit"
            disabled={pending || validation.rows.some((r) => r.hasBlockingError)}
            className="inline-flex min-h-11 items-center rounded-[4px] bg-stamp px-5 py-2 text-[14px] font-medium text-white disabled:opacity-50"
          >
            {pending ? "Scheduling..." : submitLabel(validation.rows.length)}
          </button>
        </div>
      ) : null}
    </form>
  );
}
