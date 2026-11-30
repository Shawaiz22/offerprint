"use client";

import { useActionState } from "react";
import { useActionToast } from "@/components/ToastProvider";
import { CONSENT_FIELD_LABELS, CONSENT_FIELDS } from "@/lib/consent/fields";
import { requestConsentAction } from "@/server/actions/consent-request";

export function RequestConsentForm() {
  const [state, action, pending] = useActionState(requestConsentAction, null);
  useActionToast(state);

  return (
    <form action={action} className="space-y-4">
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
          <label htmlFor="rc-email" className="block text-[14px] font-medium text-ink">
            Candidate email
          </label>
          <input
            id="rc-email"
            name="candidateEmail"
            type="email"
            required
            maxLength={254}
            placeholder="candidate@example.com"
            className="mt-1 block min-h-11 w-full rounded-[4px] border border-rule px-3 py-2 text-[14px]"
          />
        </div>
        <div>
          <label htmlFor="rc-purpose" className="block text-[14px] font-medium text-ink">
            Purpose (max 200 chars)
          </label>
          <input
            id="rc-purpose"
            name="purpose"
            type="text"
            required
            maxLength={200}
            placeholder="CTC match for Software Engineer role"
            className="mt-1 block min-h-11 w-full rounded-[4px] border border-rule px-3 py-2 text-[14px]"
          />
        </div>
      </div>

      <fieldset className="space-y-2">
        <legend className="text-[14px] font-medium text-ink">Fields requested</legend>
        <div className="flex flex-wrap gap-3">
          {CONSENT_FIELDS.map((field) => (
            <label key={field} className="inline-flex items-center gap-1.5 text-[14px]">
              <input
                type="checkbox"
                name="fields"
                value={field}
                defaultChecked={field === "annual_ctc" || field === "verification_status"}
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
        {pending ? "Sending..." : "Send consent request"}
      </button>
    </form>
  );
}
