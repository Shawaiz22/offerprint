"use client";

import { useActionState } from "react";
import { useActionToast } from "@/components/ToastProvider";
import { reportFraudAction } from "@/server/actions/fraud-report";

export function ReportFraudForm() {
  const [state, action, pending] = useActionState(reportFraudAction, null);
  useActionToast(state);

  return (
    <form action={action} className="space-y-4">
      {state && !state.ok ? (
        <div role="alert" className="rounded-[4px] border border-rejected p-3 text-[14px] text-rejected">
          {state.error.message}
        </div>
      ) : null}

      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
        <div>
          <label htmlFor="rf-target-type" className="block text-[14px] font-medium text-ink">
            What are you reporting?
          </label>
          <select
            id="rf-target-type"
            name="targetType"
            className="mt-1 block min-h-11 w-full rounded-[4px] border border-rule bg-sheet px-3 py-2 text-[14px]"
          >
            <option value="domain">External sending domain</option>
            <option value="organization">Organization (by domain)</option>
            <option value="staff">Staff member (by email)</option>
            <option value="candidate">Candidate (by email)</option>
          </select>
        </div>

        <div>
          <label htmlFor="rf-ident" className="block text-[14px] font-medium text-ink">
            Email or domain
          </label>
          <input
            id="rf-ident"
            name="targetIdentifier"
            type="text"
            required
            maxLength={254}
            placeholder="nimbusledger-careers.example"
            className="mt-1 block min-h-11 w-full rounded-[4px] border border-rule px-3 py-2 text-[14px]"
          />
        </div>
      </div>

      <div>
        <label htmlFor="rf-code" className="block text-[14px] font-medium text-ink">
          Linked offer code (optional)
        </label>
        <input
          id="rf-code"
          name="offerCode"
          type="text"
          maxLength={40}
          placeholder="OP-2026-000042"
          className="mt-1 block min-h-11 w-full max-w-xs rounded-[4px] border border-rule px-3 py-2 font-mono text-[14px]"
        />
      </div>

      <div>
        <label htmlFor="rf-desc" className="block text-[14px] font-medium text-ink">
          What happened? (max 2000 characters)
        </label>
        <textarea
          id="rf-desc"
          name="description"
          rows={4}
          required
          maxLength={2000}
          className="mt-1 block w-full rounded-[4px] border border-rule p-3 text-[14px]"
        />
      </div>

      <div>
        <label htmlFor="rf-files" className="block text-[14px] font-medium text-ink">
          Evidence files (up to 3, PDF/PNG/JPEG/WebP, max 2 MB each)
        </label>
        <input
          id="rf-files"
          name="evidenceFiles"
          type="file"
          multiple
          accept="application/pdf,image/png,image/jpeg,image/webp"
          className="mt-1 block w-full text-[14px]"
        />
      </div>

      <button
        type="submit"
        disabled={pending}
        className="inline-flex min-h-11 items-center rounded-[4px] bg-stamp px-5 py-2 text-[14px] font-medium text-white"
      >
        {pending ? "Submitting..." : "Submit report"}
      </button>
    </form>
  );
}
