"use client";

import { useActionState } from "react";
import { useActionToast } from "@/components/ToastProvider";
import { decideClaimAction } from "@/server/actions/org/claim-decision";

interface AdminClaimReviewCardProps {
  claimId: string;
  kind: "new_org" | "takeover";
  status: string;
  domain: string;
  orgName: string;
  legalName: string | null;
  registrationKind: string | null;
  registrationId: string | null;
  website: string | null;
  claimantName: string;
  claimantEmail: string;
  dnsVerified: boolean;
  authorizationDocumentId: string | null;
}

function ClaimFacts(props: AdminClaimReviewCardProps) {
  return (
    <dl className="mt-3 grid grid-cols-1 gap-2 text-[14px] sm:grid-cols-3">
      <div>
        <dt className="text-muted-ink">Registration</dt>
        <dd className="font-mono">
          {props.registrationKind?.toUpperCase() ?? "—"} {props.registrationId ?? "—"}
        </dd>
      </div>
      <div>
        <dt className="text-muted-ink">Website</dt>
        <dd>{props.website ?? "—"}</dd>
      </div>
      <div>
        <dt className="text-muted-ink">Authorization letter</dt>
        <dd>
          {props.authorizationDocumentId ? (
            <a
              href={`/api/documents/${props.authorizationDocumentId}`}
              target="_blank"
              rel="noreferrer"
              className="text-stamp underline"
            >
              Open uploaded proof
            </a>
          ) : (
            "Not uploaded"
          )}
        </dd>
      </div>
    </dl>
  );
}

function ReviewerChecklist({ domain, claimantName }: { domain: string; claimantName: string }) {
  return (
    <div className="mt-4 rounded-[4px] border border-rule bg-paper p-3 text-[12.8px] text-ink">
      <p className="font-medium">Reviewer checklist</p>
      <ul className="mt-1 list-disc pl-5 space-y-0.5 text-muted-ink">
        <li>Legal name matches MCA / registration record for CIN/LLPIN/GSTIN</li>
        <li>Website sits on the same registrable domain ({domain})</li>
        <li>DNS TXT verified or authorization letter names {claimantName} with valid signatory</li>
      </ul>
    </div>
  );
}

const DECISIONS = [
  { value: "approved", label: "Approve", className: "bg-verified text-white" },
  { value: "needs_info", label: "Ask for more info", className: "border border-pending bg-sheet text-pending" },
  { value: "rejected", label: "Reject", className: "border border-rejected bg-sheet text-rejected" },
] as const;

function DecisionForm({
  claimId,
  action,
  pending,
}: {
  claimId: string;
  action: (formData: FormData) => void;
  pending: boolean;
}) {
  return (
    <form action={action} className="mt-4 space-y-3">
      <input type="hidden" name="claimId" value={claimId} />
      <div>
        <label htmlFor={`reason-${claimId}`} className="block text-[12.8px] font-medium text-ink">
          Note / reason (required for reject or ask for more info)
        </label>
        <input
          id={`reason-${claimId}`}
          name="reason"
          type="text"
          maxLength={500}
          className="mt-1 block min-h-11 w-full rounded-[4px] border border-rule bg-sheet px-3 py-1.5 text-[14px]"
        />
      </div>
      <div className="flex flex-wrap gap-2">
        {DECISIONS.map((d) => (
          <button
            key={d.value}
            type="submit"
            name="decision"
            value={d.value}
            disabled={pending}
            className={`inline-flex min-h-11 items-center rounded-[4px] px-4 py-1.5 text-[14px] font-medium ${d.className}`}
          >
            {d.label}
          </button>
        ))}
      </div>
    </form>
  );
}

/** Admin review card for one organization claim: facts, checklist and the three decisions. */
export function AdminClaimReviewCard(props: AdminClaimReviewCardProps) {
  const [state, action, pending] = useActionState(decideClaimAction, null);
  useActionToast(state, "Claim decision recorded");

  return (
    <div className="rounded-[8px] border border-rule bg-sheet p-5">
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div>
          <h3 className="text-[16px] font-semibold text-ink">
            {props.legalName ?? props.orgName} ({props.domain})
          </h3>
          <p className="text-[12.8px] text-muted-ink">
            {props.kind === "takeover" ? "Takeover claim" : "New organization"} · Claimant:{" "}
            {props.claimantName} ({props.claimantEmail})
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          {props.dnsVerified ? (
            <span className="rounded-[4px] border border-verified px-2 py-0.5 text-[12.8px] font-medium text-verified">
              Domain verified by DNS
            </span>
          ) : null}
          <span className="rounded-[4px] border border-rule bg-paper px-2 py-0.5 text-[12.8px] text-ink">
            {props.status}
          </span>
        </div>
      </div>

      <ClaimFacts {...props} />
      <ReviewerChecklist domain={props.domain} claimantName={props.claimantName} />

      {state && !state.ok ? (
        <div role="alert" className="mt-3 rounded-[4px] border border-rejected p-2.5 text-[14px] text-rejected">
          {state.error.message}
        </div>
      ) : null}
      {state?.ok ? (
        <div role="status" className="mt-3 rounded-[4px] border border-verified p-2.5 text-[14px] text-verified">
          {state.data.message}
        </div>
      ) : null}

      <DecisionForm claimId={props.claimId} action={action} pending={pending} />
    </div>
  );
}
