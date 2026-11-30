"use client";

import { useActionState } from "react";
import { useActionToast } from "@/components/ToastProvider";
import { decideCaseAction } from "@/server/actions/fraud-admin";

export function AdminCaseDecisionForm({ caseId }: { caseId: string }) {
  const [state, action, pending] = useActionState(decideCaseAction, null);
  useActionToast(state, "Case decision recorded");

  return (
    <form action={action} className="space-y-4">
      <input type="hidden" name="caseId" value={caseId} />

      {state && !state.ok ? (
        <div role="alert" className="rounded-[4px] border border-rejected p-3 text-[14px] text-rejected">
          {state.error.message}
        </div>
      ) : null}
      {state?.ok ? (
        <div role="status" className="rounded-[4px] border border-verified p-3 text-[14px] text-verified">
          {state.data.message}
        </div>
      ) : null}

      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
        <div>
          <label htmlFor="dc-decision" className="block text-[14px] font-medium text-ink">
            Decision
          </label>
          <select
            id="dc-decision"
            name="decision"
            className="mt-1 block min-h-11 w-full rounded-[4px] border border-rule bg-sheet px-3 py-2 text-[14px]"
          >
            <option value="dismissed">Dismissed</option>
            <option value="warning">Warning</option>
            <option value="suspension">Suspension</option>
            <option value="blacklist">Blacklist</option>
          </select>
        </div>

        <div>
          <label htmlFor="dc-days" className="block text-[14px] font-medium text-ink">
            Suspension days (if Suspension)
          </label>
          <input
            id="dc-days"
            name="suspensionDays"
            type="number"
            min={1}
            max={365}
            defaultValue={30}
            className="mt-1 block min-h-11 w-full rounded-[4px] border border-rule px-3 py-2 tabular-nums text-[14px]"
          />
        </div>
      </div>

      <div>
        <label htmlFor="dc-reason" className="block text-[14px] font-medium text-ink">
          Written reason (required)
        </label>
        <textarea
          id="dc-reason"
          name="reason"
          rows={3}
          required
          maxLength={1000}
          className="mt-1 block w-full rounded-[4px] border border-rule p-3 text-[14px]"
        />
      </div>

      <button
        type="submit"
        disabled={pending}
        className="inline-flex min-h-11 items-center rounded-[4px] bg-stamp px-5 py-2 text-[14px] font-medium text-white"
      >
        {pending ? "Saving..." : "Save decision"}
      </button>
    </form>
  );
}
