"use client";

import { useActionState, useState } from "react";
import { FormError, TextField } from "@/components/forms/TextField";
import { ProofOfAuthority, type ProofMode } from "@/components/org/ProofOfAuthority";
import { useActionToast } from "@/components/ToastProvider";
import { submitClaimProofAction } from "@/server/actions/org/claim-proof";

interface ClaimProofFormProps {
  claimId: string;
  domain: string;
  orgName: string;
  dnsToken: string;
  defaultLegalName?: string;
  defaultRegistrationKind?: "cin" | "llpin" | "gstin";
  defaultRegistrationId?: string;
  defaultAddress?: string;
  defaultWebsite?: string;
}

const SELECT_CLASS =
  "mt-1.5 block min-h-11 w-full rounded-[4px] border border-rule bg-sheet px-3 py-2 text-[14px] text-ink";

/** Organization claim form: legal details plus DNS or signed-letter proof of authority. */
export function ClaimProofForm(props: ClaimProofFormProps) {
  const [mode, setMode] = useState<ProofMode>("dns");
  const [state, action, pending] = useActionState(submitClaimProofAction, null);
  useActionToast(state);
  const error = state && !state.ok ? state.error : null;
  const errorId = "claim-error";
  const shared = { error, errorId, required: true } as const;

  return (
    <form action={action} className="space-y-5">
      <input type="hidden" name="claimId" value={props.claimId} />
      <input type="hidden" name="mode" value={mode} />
      <FormError id={errorId} error={error} />
      {state?.ok ? (
        <div role="status" className="rounded-[4px] border border-verified bg-sheet p-3 text-[14px] text-verified">
          {state.data.message}
        </div>
      ) : null}

      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
        <TextField
          {...shared}
          wrapperClassName="sm:col-span-2"
          id="claim-legal-name"
          name="legalName"
          label="Legal name"
          type="text"
          defaultValue={props.defaultLegalName ?? props.orgName}
          maxLength={200}
        />
        <div>
          <label htmlFor="claim-reg-kind" className="block text-[14px] font-medium text-ink">
            Registration type
          </label>
          <select
            id="claim-reg-kind"
            name="registrationKind"
            defaultValue={props.defaultRegistrationKind ?? "cin"}
            className={SELECT_CLASS}
          >
            <option value="cin">CIN</option>
            <option value="llpin">LLPIN</option>
            <option value="gstin">GSTIN</option>
          </select>
        </div>
        <TextField
          {...shared}
          id="claim-reg-id"
          name="registrationId"
          label="CIN / LLPIN / GSTIN"
          type="text"
          defaultValue={props.defaultRegistrationId ?? ""}
          maxLength={40}
          mono
        />
        <TextField
          {...shared}
          wrapperClassName="sm:col-span-2"
          id="claim-website"
          name="website"
          label={`Official website (must be on ${props.domain})`}
          type="url"
          defaultValue={props.defaultWebsite ?? `https://${props.domain}`}
          maxLength={200}
        />
        <div className="sm:col-span-2">
          <label htmlFor="claim-address" className="block text-[14px] font-medium text-ink">
            Registered address
          </label>
          <textarea
            id="claim-address"
            name="address"
            rows={2}
            required
            defaultValue={props.defaultAddress ?? ""}
            maxLength={400}
            className="mt-1.5 block w-full rounded-[4px] border border-rule bg-sheet px-3 py-2 text-[14px] text-ink"
          />
        </div>
      </div>

      <ProofOfAuthority mode={mode} onModeChange={setMode} domain={props.domain} orgName={props.orgName} dnsToken={props.dnsToken} />

      <button
        type="submit"
        disabled={pending}
        className="inline-flex min-h-11 items-center rounded-[4px] bg-stamp px-5 py-2 text-[14px] font-medium text-white hover:opacity-95 disabled:opacity-60"
      >
        {pending ? "Submitting..." : mode === "dns" ? "Check DNS and submit" : "Submit for review"}
      </button>
    </form>
  );
}
