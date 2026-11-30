"use client";

import { useActionState } from "react";
import { CopyButton } from "@/components/CopyButton";
import { useActionToast } from "@/components/ToastProvider";
import { CONSENT_DEFAULT_DAYS, CONSENT_MAX_DAYS } from "@/lib/constants";
import { CONSENT_FIELD_LABELS, CONSENT_FIELDS } from "@/lib/consent/fields";
import { createShareLinkAction } from "@/server/actions/share-links";

export function ShareLinkForm({
  offers,
}: {
  offers: { id: string; code: string; issuerNameAtIssue: string; role: string }[];
}) {
  const [state, action, pending] = useActionState(createShareLinkAction, null);
  useActionToast(state, "Share link created.");

  return (
    <form action={action} className="space-y-4">
      {state && !state.ok ? (
        <div role="alert" className="rounded-[4px] border border-rejected p-3 text-[14px] text-rejected">
          {state.error.message}
        </div>
      ) : null}
      {state?.ok ? (
        <div role="status" className="rounded-[4px] border border-verified bg-paper p-3 text-[14px]">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <p className="font-medium text-verified">Share link created (staff-only):</p>
            <CopyButton value={state.data.shareUrl} label="Copy link" />
          </div>
          <p className="mt-1 break-all font-mono text-[12.8px] text-ink">{state.data.shareUrl}</p>
        </div>
      ) : null}

      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
        <div>
          <label htmlFor="sl-offer" className="block text-[14px] font-medium text-ink">
            Offer to share
          </label>
          <select
            id="sl-offer"
            name="offerId"
            required
            className="mt-1 block min-h-11 w-full rounded-[4px] border border-rule bg-sheet px-3 py-2 text-[14px]"
          >
            {offers.map((o) => (
              <option key={o.id} value={o.id}>
                {o.code} — {o.issuerNameAtIssue} ({o.role})
              </option>
            ))}
          </select>
        </div>

        <div>
          <label htmlFor="sl-days" className="block text-[14px] font-medium text-ink">
            Expires in (days, max {CONSENT_MAX_DAYS})
          </label>
          <input
            id="sl-days"
            name="days"
            type="number"
            min={1}
            max={CONSENT_MAX_DAYS}
            defaultValue={CONSENT_DEFAULT_DAYS}
            className="mt-1 block min-h-11 w-full rounded-[4px] border border-rule px-3 py-2 tabular-nums text-[14px]"
          />
        </div>
      </div>

      <fieldset className="space-y-2">
        <legend className="text-[14px] font-medium text-ink">Fields to share</legend>
        <div className="flex flex-wrap gap-3">
          {CONSENT_FIELDS.map((field) => (
            <label key={field} className="inline-flex items-center gap-1.5 text-[14px]">
              <input
                type="checkbox"
                name="fields"
                value={field}
                defaultChecked={field === "verification_status"}
              />
              <span>{CONSENT_FIELD_LABELS[field]}</span>
            </label>
          ))}
        </div>
      </fieldset>

      <button
        type="submit"
        disabled={pending}
        className="inline-flex min-h-11 items-center rounded-[4px] bg-stamp px-5 py-2 text-[14px] font-medium text-white"
      >
        {pending ? "Creating link..." : "Create share link"}
      </button>
    </form>
  );
}
