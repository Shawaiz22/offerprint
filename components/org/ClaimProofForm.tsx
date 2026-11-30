"use client";

import { useActionState, useState } from "react";
import { CopyButton } from "@/components/CopyButton";
import { useActionToast } from "@/components/ToastProvider";
import { submitClaimProofAction } from "@/server/actions/org";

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

export function ClaimProofForm(props: ClaimProofFormProps) {
  const [mode, setMode] = useState<"dns" | "letter">("dns");
  const [state, action, pending] = useActionState(submitClaimProofAction, null);
  useActionToast(state);

  return (
    <form action={action} className="space-y-5">
      <input type="hidden" name="claimId" value={props.claimId} />
      <input type="hidden" name="mode" value={mode} />

      {state && !state.ok ? (
        <div
          role="alert"
          className="rounded-[4px] border border-rejected bg-sheet p-3 text-[14px] text-rejected"
        >
          {state.error.message}
        </div>
      ) : null}

      {state?.ok ? (
        <div
          role="status"
          className="rounded-[4px] border border-verified bg-sheet p-3 text-[14px] text-verified"
        >
          {state.data.message}
        </div>
      ) : null}

      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
        <div className="sm:col-span-2">
          <label htmlFor="claim-legal-name" className="block text-[14px] font-medium text-ink">
            Legal name
          </label>
          <input
            id="claim-legal-name"
            name="legalName"
            type="text"
            required
            defaultValue={props.defaultLegalName ?? props.orgName}
            maxLength={200}
            className="mt-1.5 block min-h-11 w-full rounded-[4px] border border-rule bg-sheet px-3 py-2 text-[14px] text-ink"
          />
        </div>

        <div>
          <label htmlFor="claim-reg-kind" className="block text-[14px] font-medium text-ink">
            Registration type
          </label>
          <select
            id="claim-reg-kind"
            name="registrationKind"
            defaultValue={props.defaultRegistrationKind ?? "cin"}
            className="mt-1.5 block min-h-11 w-full rounded-[4px] border border-rule bg-sheet px-3 py-2 text-[14px] text-ink"
          >
            <option value="cin">CIN</option>
            <option value="llpin">LLPIN</option>
            <option value="gstin">GSTIN</option>
          </select>
        </div>

        <div>
          <label htmlFor="claim-reg-id" className="block text-[14px] font-medium text-ink">
            CIN / LLPIN / GSTIN
          </label>
          <input
            id="claim-reg-id"
            name="registrationId"
            type="text"
            required
            defaultValue={props.defaultRegistrationId ?? ""}
            maxLength={40}
            className="mt-1.5 block min-h-11 w-full rounded-[4px] border border-rule bg-sheet px-3 py-2 font-mono text-[14px] text-ink"
          />
        </div>

        <div className="sm:col-span-2">
          <label htmlFor="claim-website" className="block text-[14px] font-medium text-ink">
            Official website (must be on {props.domain})
          </label>
          <input
            id="claim-website"
            name="website"
            type="url"
            required
            defaultValue={props.defaultWebsite ?? `https://${props.domain}`}
            maxLength={200}
            className="mt-1.5 block min-h-11 w-full rounded-[4px] border border-rule bg-sheet px-3 py-2 text-[14px] text-ink"
          />
        </div>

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

      <fieldset className="space-y-3 rounded-[8px] border border-rule bg-paper p-4">
        <legend className="px-1 text-[14px] font-semibold text-ink">Proof of authority</legend>
        <div className="flex flex-wrap gap-2">
          <button
            type="button"
            onClick={() => setMode("dns")}
            aria-pressed={mode === "dns"}
            className={`min-h-11 rounded-[4px] border px-3 py-2 text-[14px] font-medium ${
              mode === "dns" ? "border-stamp bg-sheet text-stamp" : "border-rule bg-sheet text-ink"
            }`}
          >
            Verify with DNS TXT
          </button>
          <button
            type="button"
            onClick={() => setMode("letter")}
            aria-pressed={mode === "letter"}
            className={`min-h-11 rounded-[4px] border px-3 py-2 text-[14px] font-medium ${
              mode === "letter"
                ? "border-stamp bg-sheet text-stamp"
                : "border-rule bg-sheet text-ink"
            }`}
          >
            Upload authorization letter
          </button>
        </div>

        {mode === "dns" ? (
          <div className="space-y-2 text-[14px] text-ink">
            <p>Add this TXT record to your domain DNS:</p>
            <div className="rounded-[4px] border border-rule bg-sheet p-3 font-mono text-[12.8px]">
              <p>Host: _offerprint.{props.domain}</p>
              <div className="mt-1 flex flex-wrap items-center justify-between gap-2">
                <p className="break-all">Value: offerprint-verify={props.dnsToken}</p>
                <CopyButton value={`offerprint-verify=${props.dnsToken}`} label="Copy value" />
              </div>
            </div>
          </div>
        ) : (
          <div className="space-y-3 text-[14px]">
            <p className="text-muted-ink">
              Print the template on company letterhead, have a director or registrar sign it, and
              upload the PDF or photo (max 2 MB).
            </p>
            <a
              href={`/api/org/auth-letter-template?domain=${encodeURIComponent(props.domain)}&org=${encodeURIComponent(props.orgName)}`}
              className="inline-flex min-h-11 items-center rounded-[4px] border border-rule bg-sheet px-4 py-2 text-[14px] font-medium text-stamp underline"
            >
              Download letter template (PDF)
            </a>
            <div>
              <label htmlFor="claim-auth-file" className="block text-[14px] font-medium text-ink">
                Signed authorization letter
              </label>
              <input
                id="claim-auth-file"
                name="authorizationFile"
                type="file"
                accept="application/pdf,image/png,image/jpeg,image/webp"
                className="mt-1.5 block w-full text-[14px] text-ink"
              />
            </div>
          </div>
        )}
      </fieldset>

      <button
        type="submit"
        disabled={pending}
        className="inline-flex min-h-11 items-center rounded-[4px] bg-stamp px-5 py-2 text-[14px] font-medium text-white hover:opacity-95 disabled:opacity-60"
      >
        {pending
          ? "Submitting..."
          : mode === "dns"
            ? "Check DNS and submit"
            : "Submit for review"}
      </button>
    </form>
  );
}
