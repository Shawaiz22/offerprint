"use client";

import { useActionState, useState } from "react";
import { useActionToast } from "@/components/ToastProvider";
import { formatInr } from "@/lib/format";
import { validateOfferBatchCsv, type BatchValidationResult } from "@/lib/offers/validate-batch";
import { issueBulkBatchAction, issueSingleOfferAction } from "@/server/actions/offers";

export function SingleOfferForm({ undoWindowMinutes }: { undoWindowMinutes: number }) {
  const [state, action, pending] = useActionState(issueSingleOfferAction, null);
  useActionToast(state, "Offer issued");
  const [reviewing, setReviewing] = useState(false);
  const [preview, setPreview] = useState({
    candidateName: "",
    candidateEmail: "",
    role: "",
    annualCtc: "",
  });

  return (
    <form
      action={action}
      onChange={(e) => {
        const fd = new FormData(e.currentTarget);
        setPreview({
          candidateName: String(fd.get("candidateName") ?? ""),
          candidateEmail: String(fd.get("candidateEmail") ?? ""),
          role: String(fd.get("role") ?? ""),
          annualCtc: String(fd.get("annualCtc") ?? ""),
        });
      }}
      className="space-y-4"
    >
      {state && !state.ok ? (
        <div role="alert" className="rounded-[4px] border border-rejected bg-sheet p-3 text-[14px] text-rejected">
          {state.error.message}
        </div>
      ) : null}

      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
        <div>
          <label htmlFor="so-name" className="block text-[14px] font-medium text-ink">
            Candidate name
          </label>
          <input
            id="so-name"
            name="candidateName"
            type="text"
            required
            maxLength={120}
            className="mt-1 block min-h-11 w-full rounded-[4px] border border-rule bg-sheet px-3 py-2 text-[14px]"
          />
        </div>
        <div>
          <label htmlFor="so-email" className="block text-[14px] font-medium text-ink">
            Candidate email
          </label>
          <input
            id="so-email"
            name="candidateEmail"
            type="email"
            required
            maxLength={254}
            className="mt-1 block min-h-11 w-full rounded-[4px] border border-rule bg-sheet px-3 py-2 text-[14px]"
          />
        </div>
        <div>
          <label htmlFor="so-role" className="block text-[14px] font-medium text-ink">
            Role
          </label>
          <input
            id="so-role"
            name="role"
            type="text"
            required
            maxLength={120}
            className="mt-1 block min-h-11 w-full rounded-[4px] border border-rule bg-sheet px-3 py-2 text-[14px]"
          />
        </div>
        <div>
          <label htmlFor="so-location" className="block text-[14px] font-medium text-ink">
            Location
          </label>
          <input
            id="so-location"
            name="location"
            type="text"
            maxLength={120}
            className="mt-1 block min-h-11 w-full rounded-[4px] border border-rule bg-sheet px-3 py-2 text-[14px]"
          />
        </div>
        <div>
          <label htmlFor="so-ctc" className="block text-[14px] font-medium text-ink">
            Annual CTC (rupees)
          </label>
          <input
            id="so-ctc"
            name="annualCtc"
            type="number"
            required
            min={1}
            className="mt-1 block min-h-11 w-full rounded-[4px] border border-rule bg-sheet px-3 py-2 tabular-nums text-[14px]"
          />
        </div>
        <div>
          <label htmlFor="so-fixed" className="block text-[14px] font-medium text-ink">
            Annual fixed (rupees)
          </label>
          <input
            id="so-fixed"
            name="annualFixed"
            type="number"
            required
            min={0}
            className="mt-1 block min-h-11 w-full rounded-[4px] border border-rule bg-sheet px-3 py-2 tabular-nums text-[14px]"
          />
        </div>
        <div>
          <label htmlFor="so-variable" className="block text-[14px] font-medium text-ink">
            Annual variable (rupees)
          </label>
          <input
            id="so-variable"
            name="annualVariable"
            type="number"
            min={0}
            defaultValue={0}
            className="mt-1 block min-h-11 w-full rounded-[4px] border border-rule bg-sheet px-3 py-2 tabular-nums text-[14px]"
          />
        </div>
        <div>
          <label htmlFor="so-offer-date" className="block text-[14px] font-medium text-ink">
            Offer date
          </label>
          <input
            id="so-offer-date"
            name="offerDate"
            type="date"
            required
            defaultValue={new Date().toISOString().slice(0, 10)}
            className="mt-1 block min-h-11 w-full rounded-[4px] border border-rule bg-sheet px-3 py-2 tabular-nums text-[14px]"
          />
        </div>
        <div>
          <label htmlFor="so-joining-date" className="block text-[14px] font-medium text-ink">
            Joining date (optional)
          </label>
          <input
            id="so-joining-date"
            name="joiningDate"
            type="date"
            className="mt-1 block min-h-11 w-full rounded-[4px] border border-rule bg-sheet px-3 py-2 tabular-nums text-[14px]"
          />
        </div>
        <div>
          <label htmlFor="so-expires" className="block text-[14px] font-medium text-ink">
            Expires on (optional)
          </label>
          <input
            id="so-expires"
            name="expiresOn"
            type="date"
            className="mt-1 block min-h-11 w-full rounded-[4px] border border-rule bg-sheet px-3 py-2 tabular-nums text-[14px]"
          />
        </div>
      </div>

      <div>
        <label htmlFor="so-pdf" className="block text-[14px] font-medium text-ink">
          Attach company offer letter PDF (optional; otherwise Offerprint generates one with QR)
        </label>
        <input
          id="so-pdf"
          name="letterPdf"
          type="file"
          accept="application/pdf"
          className="mt-1 block w-full text-[14px]"
        />
      </div>

      {reviewing ? (
        <div className="rounded-[8px] border border-rule bg-paper p-4 space-y-2 text-[14px]">
          <p className="font-semibold text-ink">Review before issuing</p>
          <p>
            <strong>{preview.candidateName || "—"}</strong> ({preview.candidateEmail || "—"}) ·{" "}
            {preview.role || "—"} ·{" "}
            <span className="tabular-nums">
              {preview.annualCtc ? formatInr(Number(preview.annualCtc)) : "—"}
            </span>
          </p>
          <p className="text-[12.8px] text-muted-ink">
            Email goes out after your {undoWindowMinutes}-minute undo window.
          </p>
          <div className="flex gap-2 pt-1">
            <button
              type="submit"
              disabled={pending}
              className="inline-flex min-h-11 items-center rounded-[4px] bg-stamp px-5 py-2 text-[14px] font-medium text-white"
            >
              {pending ? "Issuing..." : "Issue offer"}
            </button>
            <button
              type="button"
              onClick={() => setReviewing(false)}
              className="inline-flex min-h-11 items-center rounded-[4px] border border-rule bg-sheet px-4 py-2 text-[14px]"
            >
              Edit
            </button>
          </div>
        </div>
      ) : (
        <button
          type="button"
          onClick={() => setReviewing(true)}
          className="inline-flex min-h-11 items-center rounded-[4px] bg-stamp px-5 py-2 text-[14px] font-medium text-white"
        >
          Review offer
        </button>
      )}
    </form>
  );
}

export function BulkCsvOfferForm() {
  const [csvText, setCsvText] = useState("");
  const [validation, setValidation] = useState<BatchValidationResult | null>(null);
  const [state, action, pending] = useActionState(issueBulkBatchAction, null);
  useActionToast(state, "Offer batch scheduled");

  function handleFileChange(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      const text = String(reader.result ?? "");
      setCsvText(text);
      setValidation(validateOfferBatchCsv(text));
    };
    reader.readAsText(file);
  }

  return (
    <form action={action} className="space-y-4">
      <input type="hidden" name="csvText" value={csvText} />

      {state && !state.ok ? (
        <div role="alert" className="rounded-[4px] border border-rejected bg-sheet p-3 text-[14px] text-rejected">
          {state.error.message}
        </div>
      ) : null}

      <div className="flex flex-wrap items-center justify-between gap-2">
        <label htmlFor="csv-file-input" className="block text-[14px] font-medium text-ink">
          Upload CSV (max 200 rows)
        </label>
        <a href="/api/offers/sample-csv" className="text-[14px] text-stamp underline">
          Download sample CSV
        </a>
      </div>

      <input
        id="csv-file-input"
        type="file"
        accept=".csv,text/csv"
        onChange={handleFileChange}
        className="block w-full text-[14px]"
      />

      <div>
        <label htmlFor="csv-paste" className="block text-[14px] font-medium text-ink">
          Or paste CSV rows
        </label>
        <textarea
          id="csv-paste"
          rows={5}
          value={csvText}
          onChange={(e) => {
            setCsvText(e.target.value);
            setValidation(e.target.value.trim() ? validateOfferBatchCsv(e.target.value) : null);
          }}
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
          <div className="overflow-x-auto rounded-[4px] border border-rule">
            <table className="w-full border-collapse text-left text-[13px]">
              <caption className="sr-only">CSV preview with row checks</caption>
              <thead className="bg-paper text-muted-ink">
                <tr className="border-b border-rule">
                  <th className="p-2">Row</th>
                  <th className="p-2">Candidate</th>
                  <th className="p-2">Role</th>
                  <th className="p-2">CTC</th>
                  <th className="p-2">Flags</th>
                  <th className="p-2">Confirm</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-rule bg-sheet">
                {validation.rows.map((row) => (
                  <tr key={row.rowNumber}>
                    <td className="p-2 tabular-nums">{row.rowNumber}</td>
                    <td className="p-2">
                      <p className="font-medium">{row.candidateName || "—"}</p>
                      <p className="text-[12px] text-muted-ink">{row.candidateEmail || "—"}</p>
                    </td>
                    <td className="p-2">{row.role || "—"}</td>
                    <td className="p-2 tabular-nums">{formatInr(row.annualCtc)}</td>
                    <td className="p-2">
                      {row.flags.length === 0 ? (
                        <span className="text-verified">OK</span>
                      ) : (
                        <ul className="list-disc pl-4 text-rejected">
                          {row.flags.map((f) => (
                            <li key={f}>{f}</li>
                          ))}
                        </ul>
                      )}
                    </td>
                    <td className="p-2">
                      {row.flags.length > 0 && !row.hasBlockingError ? (
                        <label className="inline-flex items-center gap-1.5 text-[12px]">
                          <input type="checkbox" name="checkedRow" value={String(row.rowNumber)} />
                          <span>I&apos;ve checked this</span>
                        </label>
                      ) : row.hasBlockingError ? (
                        <span className="text-[12px] text-rejected">Fix row</span>
                      ) : (
                        "—"
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          <button
            type="submit"
            disabled={pending || validation.rows.some((r) => r.hasBlockingError)}
            className="inline-flex min-h-11 items-center rounded-[4px] bg-stamp px-5 py-2 text-[14px] font-medium text-white disabled:opacity-50"
          >
            {pending
              ? "Scheduling..."
              : `Issue ${validation.rows.length} offer${validation.rows.length === 1 ? "" : "s"} to ${validation.rows.length} ${validation.rows.length === 1 ? "person" : "people"}`}
          </button>
        </div>
      ) : null}
    </form>
  );
}
