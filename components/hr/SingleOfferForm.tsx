"use client";

import { useActionState, useState } from "react";
import { FormError, TextField } from "@/components/forms/TextField";
import { useActionToast } from "@/components/ToastProvider";
import { formatInr } from "@/lib/format";
import { issueSingleOfferAction } from "@/server/actions/offers-issue";

type Preview = { candidateName: string; candidateEmail: string; role: string; annualCtc: string };

function readPreview(form: HTMLFormElement): Preview {
  const fd = new FormData(form);
  const text = (key: string) => String(fd.get(key) ?? "");
  return {
    candidateName: text("candidateName"),
    candidateEmail: text("candidateEmail"),
    role: text("role"),
    annualCtc: text("annualCtc"),
  };
}

function ReviewPanel({
  preview,
  undoWindowMinutes,
  pending,
  onEdit,
}: {
  preview: Preview;
  undoWindowMinutes: number;
  pending: boolean;
  onEdit: () => void;
}) {
  return (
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
          onClick={onEdit}
          className="inline-flex min-h-11 items-center rounded-[4px] border border-rule bg-sheet px-4 py-2 text-[14px]"
        >
          Edit
        </button>
      </div>
    </div>
  );
}

/** Form to issue one offer, with a review step that shows the key fields before submitting. */
export function SingleOfferForm({ undoWindowMinutes }: { undoWindowMinutes: number }) {
  const [state, action, pending] = useActionState(issueSingleOfferAction, null);
  useActionToast(state, "Offer issued");
  const [reviewing, setReviewing] = useState(false);
  const [preview, setPreview] = useState<Preview>({ candidateName: "", candidateEmail: "", role: "", annualCtc: "" });
  const error = state && !state.ok ? state.error : null;
  const errorId = "so-error";
  const shared = { error, errorId } as const;

  return (
    <form action={action} onChange={(e) => setPreview(readPreview(e.currentTarget))} className="space-y-4">
      <FormError id={errorId} error={error} />
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
        <TextField {...shared} id="so-name" name="candidateName" label="Candidate name" type="text" required maxLength={120} />
        <TextField {...shared} id="so-email" name="candidateEmail" label="Candidate email" type="email" required maxLength={254} />
        <TextField {...shared} id="so-role" name="role" label="Role" type="text" required maxLength={120} />
        <TextField {...shared} id="so-location" name="location" label="Location" type="text" maxLength={120} />
        <TextField {...shared} id="so-ctc" name="annualCtc" label="Annual CTC (rupees)" type="number" required min={1} />
        <TextField {...shared} id="so-fixed" name="annualFixed" label="Annual fixed (rupees)" type="number" required min={0} />
        <TextField {...shared} id="so-variable" name="annualVariable" label="Annual variable (rupees)" type="number" min={0} defaultValue={0} />
        <TextField
          {...shared}
          id="so-offer-date"
          name="offerDate"
          label="Offer date"
          type="date"
          required
          defaultValue={new Date().toISOString().slice(0, 10)}
        />
        <TextField {...shared} id="so-joining-date" name="joiningDate" label="Joining date (optional)" type="date" />
        <TextField {...shared} id="so-expires" name="expiresOn" label="Expires on (optional)" type="date" />
      </div>

      <div>
        <label htmlFor="so-pdf" className="block text-[14px] font-medium text-ink">
          Attach company offer letter PDF (optional; otherwise Offerprint generates one with QR)
        </label>
        <input id="so-pdf" name="letterPdf" type="file" accept="application/pdf" className="mt-1 block w-full text-[14px]" />
      </div>

      {reviewing ? (
        <ReviewPanel
          preview={preview}
          undoWindowMinutes={undoWindowMinutes}
          pending={pending}
          onEdit={() => setReviewing(false)}
        />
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
