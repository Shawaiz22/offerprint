"use client";

import { useActionState } from "react";
import { useActionToast } from "@/components/ToastProvider";
import { UNDO_WINDOW_MAX, UNDO_WINDOW_MIN } from "@/lib/constants";
import { requestOrgChangeAction, updateOrgFreeFieldsAction } from "@/server/actions/org/settings";

interface OrgFreeFieldsFormProps {
  displayName: string;
  address: string;
  phone: string;
  description: string;
  undoWindowMinutes: number;
}

export function OrgFreeFieldsForm(props: OrgFreeFieldsFormProps) {
  const [state, action, pending] = useActionState(updateOrgFreeFieldsAction, null);
  useActionToast(state, "Settings saved");

  return (
    <form action={action} className="space-y-4">
      {state && !state.ok ? (
        <div role="alert" className="rounded-[4px] border border-rejected bg-sheet p-3 text-[14px] text-rejected">
          {state.error.message}
        </div>
      ) : null}
      {state?.ok ? (
        <div role="status" className="rounded-[4px] border border-verified bg-sheet p-3 text-[14px] text-verified">
          {state.data.message}
        </div>
      ) : null}

      <div>
        <label htmlFor="org-set-display" className="block text-[14px] font-medium text-ink">
          Display name
        </label>
        <input
          id="org-set-display"
          name="displayName"
          type="text"
          required
          defaultValue={props.displayName}
          maxLength={200}
          className="mt-1.5 block min-h-11 w-full rounded-[4px] border border-rule bg-sheet px-3 py-2 text-[14px]"
        />
      </div>

      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
        <div>
          <label htmlFor="org-set-phone" className="block text-[14px] font-medium text-ink">
            Phone
          </label>
          <input
            id="org-set-phone"
            name="phone"
            type="text"
            defaultValue={props.phone}
            maxLength={30}
            className="mt-1.5 block min-h-11 w-full rounded-[4px] border border-rule bg-sheet px-3 py-2 text-[14px]"
          />
        </div>
        <div>
          <label htmlFor="org-set-undo" className="block text-[14px] font-medium text-ink">
            Batch undo window (minutes, {UNDO_WINDOW_MIN} to {UNDO_WINDOW_MAX})
          </label>
          <input
            id="org-set-undo"
            name="undoWindowMinutes"
            type="number"
            min={UNDO_WINDOW_MIN}
            max={UNDO_WINDOW_MAX}
            defaultValue={props.undoWindowMinutes}
            className="mt-1.5 block min-h-11 w-full rounded-[4px] border border-rule bg-sheet px-3 py-2 tabular-nums text-[14px]"
          />
        </div>
      </div>

      <div>
        <label htmlFor="org-set-address" className="block text-[14px] font-medium text-ink">
          Address
        </label>
        <input
          id="org-set-address"
          name="address"
          type="text"
          defaultValue={props.address}
          maxLength={400}
          className="mt-1.5 block min-h-11 w-full rounded-[4px] border border-rule bg-sheet px-3 py-2 text-[14px]"
        />
      </div>

      <div>
        <label htmlFor="org-set-desc" className="block text-[14px] font-medium text-ink">
          Description
        </label>
        <textarea
          id="org-set-desc"
          name="description"
          rows={3}
          defaultValue={props.description}
          maxLength={1000}
          className="mt-1.5 block w-full rounded-[4px] border border-rule bg-sheet px-3 py-2 text-[14px]"
        />
      </div>

      <button
        type="submit"
        disabled={pending}
        className="inline-flex min-h-11 items-center rounded-[4px] bg-stamp px-5 py-2 text-[14px] font-medium text-white"
      >
        {pending ? "Saving..." : "Save settings"}
      </button>
    </form>
  );
}

export function OrgChangeRequestForm() {
  const [state, action, pending] = useActionState(requestOrgChangeAction, null);
  useActionToast(state, "Change request submitted");

  return (
    <form action={action} className="space-y-4">
      {state && !state.ok ? (
        <div role="alert" className="rounded-[4px] border border-rejected bg-sheet p-3 text-[14px] text-rejected">
          {state.error.message}
        </div>
      ) : null}
      {state?.ok ? (
        <div role="status" className="rounded-[4px] border border-verified bg-sheet p-3 text-[14px] text-verified">
          {state.data.message}
        </div>
      ) : null}

      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
        <div>
          <label htmlFor="cr-field" className="block text-[14px] font-medium text-ink">
            Field to change
          </label>
          <select
            id="cr-field"
            name="field"
            className="mt-1.5 block min-h-11 w-full rounded-[4px] border border-rule bg-sheet px-3 py-2 text-[14px]"
          >
            <option value="legal_name">Legal name</option>
            <option value="registration_id">CIN / LLPIN / GSTIN</option>
            <option value="primary_domain">Primary domain</option>
            <option value="extra_domain">Add extra domain</option>
          </select>
        </div>

        <div>
          <label htmlFor="cr-new-value" className="block text-[14px] font-medium text-ink">
            New value
          </label>
          <input
            id="cr-new-value"
            name="newValue"
            type="text"
            required
            maxLength={200}
            className="mt-1.5 block min-h-11 w-full rounded-[4px] border border-rule bg-sheet px-3 py-2 text-[14px]"
          />
        </div>
      </div>

      <div>
        <label htmlFor="cr-reason" className="block text-[14px] font-medium text-ink">
          Reason for change
        </label>
        <input
          id="cr-reason"
          name="reason"
          type="text"
          required
          maxLength={500}
          className="mt-1.5 block min-h-11 w-full rounded-[4px] border border-rule bg-sheet px-3 py-2 text-[14px]"
        />
      </div>

      <div>
        <label htmlFor="cr-proof" className="block text-[14px] font-medium text-ink">
          Proof document (PDF, PNG, or JPEG, max 2 MB)
        </label>
        <input
          id="cr-proof"
          name="proofFile"
          type="file"
          required
          accept="application/pdf,image/png,image/jpeg,image/webp"
          className="mt-1.5 block w-full text-[14px]"
        />
      </div>

      <button
        type="submit"
        disabled={pending}
        className="inline-flex min-h-11 items-center rounded-[4px] bg-stamp px-5 py-2 text-[14px] font-medium text-white"
      >
        {pending ? "Submitting..." : "Request change"}
      </button>
    </form>
  );
}
