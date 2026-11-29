"use client";

import { useActionState } from "react";
import { checkCtcMatchAction } from "@/server/actions/verify";

export function CtcMatchForm({ verifyToken }: { verifyToken: string }) {
  const [state, action, pending] = useActionState(checkCtcMatchAction, null);

  return (
    <form action={action} className="space-y-3">
      <input type="hidden" name="verifyToken" value={verifyToken} />
      <div>
        <label htmlFor="ctc-check-input" className="block text-[14px] font-medium text-ink">
          Enter the annual CTC shown on the letter (in rupees)
        </label>
        <input
          id="ctc-check-input"
          name="annualCtc"
          type="number"
          required
          min={1}
          placeholder="950000"
          className="mt-1.5 block min-h-11 w-full max-w-xs rounded-[4px] border border-rule bg-sheet px-3 py-2 tabular-nums text-[14px] text-ink"
        />
      </div>
      <button
        type="submit"
        disabled={pending}
        className="inline-flex min-h-11 items-center rounded-[4px] bg-stamp px-4 py-2 text-[14px] font-medium text-white"
      >
        {pending ? "Checking..." : "Check CTC"}
      </button>

      {state && !state.ok ? (
        <p role="alert" className="text-[14px] text-rejected">
          {state.error.message}
        </p>
      ) : null}

      {state?.ok ? (
        <p
          role="status"
          aria-live="polite"
          className={`text-[16px] font-semibold ${
            state.data.result === "Match" ? "text-verified" : "text-rejected"
          }`}
        >
          {state.data.result}
        </p>
      ) : null}
    </form>
  );
}
