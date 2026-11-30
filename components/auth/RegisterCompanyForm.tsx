"use client";

import Link from "next/link";
import { useActionState } from "react";
import { OtpStep } from "@/components/auth/OtpStep";
import { FormError, TextField, type FormErrorInfo } from "@/components/forms/TextField";
import { useActionToast } from "@/components/ToastProvider";
import { startSignupAction, verifySignupOtpAction } from "@/server/actions/auth/signup";

function OrgTypeSelect({ error, errorId }: { error: FormErrorInfo | null; errorId: string }) {
  const invalid = error?.field === "orgType";
  return (
    <div>
      <label htmlFor="org-type" className="block text-[14px] font-medium text-ink">
        Organization type
      </label>
      <select
        id="org-type"
        name="orgType"
        required
        defaultValue="company"
        aria-invalid={invalid || undefined}
        aria-describedby={invalid ? errorId : undefined}
        className="mt-1.5 block min-h-11 w-full rounded-[4px] border border-rule bg-sheet px-3 py-2 text-[14px] text-ink"
      >
        <option value="company">Company (issues its own offers)</option>
        <option value="agency">Recruitment agency</option>
        <option value="institution">College or university placement cell</option>
      </select>
    </div>
  );
}

function OrgDetailsStep({
  action,
  error,
  pending,
}: {
  action: (formData: FormData) => void;
  error: FormErrorInfo | null;
  pending: boolean;
}) {
  const errorId = "org-error";
  const shared = { error, errorId, required: true } as const;
  return (
    <form action={action} className="space-y-4">
      <input type="hidden" name="flow" value="org" />
      <FormError id={errorId} error={error} />
      <OrgTypeSelect error={error} errorId={errorId} />
      <TextField {...shared} id="org-display-name" name="orgDisplayName" label="Organization name" type="text" maxLength={200} placeholder="Nimbus Ledger Pvt Ltd" />
      <TextField {...shared} id="org-user-name" name="name" label="Your full name" type="text" maxLength={120} />
      <TextField {...shared} id="org-work-email" name="email" label="Work email (on your organization's domain)" type="email" maxLength={254} />
      <TextField {...shared} id="org-phone" name="phone" label="Phone number" type="tel" placeholder="+91 9876543210" />
      <TextField {...shared} id="org-designation" name="designation" label="Designation" type="text" maxLength={120} placeholder="Head of People" />
      <TextField {...shared} id="org-password" name="password" label="Password" type="password" minLength={8} maxLength={128} autoComplete="new-password" />
      <button
        type="submit"
        disabled={pending}
        className="inline-flex min-h-11 items-center rounded-[4px] bg-stamp px-5 py-2 text-[14px] font-medium text-white hover:opacity-95 disabled:opacity-60"
      >
        {pending ? "Sending code..." : "Send verification code"}
      </button>
    </form>
  );
}

/** Organization registration: owner details, email code, then a link to log in and submit proof. */
export function RegisterCompanyForm() {
  const [startState, startAction, startPending] = useActionState(startSignupAction, null);
  const [verifyState, verifyAction, verifyPending] = useActionState(verifySignupOtpAction, null);
  useActionToast(startState);
  useActionToast(verifyState, "Account verified");

  if (verifyState?.ok) {
    return (
      <div className="space-y-4">
        <div role="status" className="rounded-[4px] border border-verified bg-sheet p-4 text-[14px] text-verified">
          {verifyState.data.message}
        </div>
        <Link
          href={verifyState.data.redirectTo}
          className="inline-flex min-h-11 items-center rounded-[4px] bg-stamp px-5 py-2 text-[14px] font-medium text-white"
        >
          Log in to submit proof
        </Link>
      </div>
    );
  }
  if (startState?.ok) {
    return (
      <OtpStep
        action={verifyAction}
        email={startState.data.email}
        message={startState.data.message}
        error={verifyState && !verifyState.ok ? verifyState.error : null}
        pending={verifyPending}
        idPrefix="org"
        submitLabel="Verify email and continue"
      />
    );
  }
  return (
    <OrgDetailsStep action={startAction} error={startState && !startState.ok ? startState.error : null} pending={startPending} />
  );
}
