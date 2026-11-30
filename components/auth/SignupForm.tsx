"use client";

import Link from "next/link";
import { useActionState, useState } from "react";
import { OtpStep } from "@/components/auth/OtpStep";
import { FormError, TextField, type FormErrorInfo } from "@/components/forms/TextField";
import { useActionToast } from "@/components/ToastProvider";
import { startSignupAction, verifySignupOtpAction } from "@/server/actions/auth/signup";

type Flow = "candidate" | "staff";

const LINK_PRIMARY =
  "inline-flex min-h-11 items-center rounded-[4px] bg-stamp px-5 py-2 text-[14px] font-medium text-white";
const LINK_SECONDARY =
  "inline-flex min-h-11 items-center rounded-[4px] border border-rule bg-sheet px-5 py-2 text-[14px] font-medium text-ink";

function waitingText(count: number): string {
  return `${count} verification request${count === 1 ? " is" : "s are"} waiting for your domain.`;
}

function SignupDone({
  message,
  redirectTo,
  showRegisterOrgLink,
  waitingCount,
}: {
  message: string;
  redirectTo: string;
  showRegisterOrgLink: boolean;
  waitingCount: number | undefined;
}) {
  return (
    <div className="space-y-4">
      <div role="status" className="rounded-[4px] border border-verified bg-sheet p-4 text-[14px] text-verified">
        {message}
      </div>
      {waitingCount ? <p className="text-[14px] text-ink">{waitingText(waitingCount)}</p> : null}
      <div className="flex flex-wrap gap-3">
        <Link href={redirectTo} className={LINK_PRIMARY}>
          Continue to log in
        </Link>
        {showRegisterOrgLink ? (
          <Link href="/register-company" className={LINK_SECONDARY}>
            Register your company
          </Link>
        ) : null}
      </div>
    </div>
  );
}

function FlowChoice({ flow, onChange }: { flow: Flow; onChange: (flow: Flow) => void }) {
  const options: { value: Flow; label: string }[] = [
    { value: "candidate", label: "I'm looking at offers" },
    { value: "staff", label: "I hire for a company" },
  ];
  return (
    <fieldset className="space-y-2">
      <legend className="text-[14px] font-medium text-ink">How will you use Offerprint?</legend>
      <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
        {options.map((o) => (
          <button
            key={o.value}
            type="button"
            onClick={() => onChange(o.value)}
            aria-pressed={flow === o.value}
            className={`min-h-11 rounded-[4px] border px-3 py-2 text-left text-[14px] font-medium ${
              flow === o.value ? "border-stamp bg-paper text-stamp" : "border-rule bg-sheet text-ink"
            }`}
          >
            {o.label}
          </button>
        ))}
      </div>
    </fieldset>
  );
}

function DetailsStep({
  action,
  error,
  pending,
}: {
  action: (formData: FormData) => void;
  error: FormErrorInfo | null;
  pending: boolean;
}) {
  const [flow, setFlow] = useState<Flow>("candidate");
  const errorId = "signup-error";
  return (
    <form action={action} className="space-y-4">
      <input type="hidden" name="flow" value={flow} />
      <FlowChoice flow={flow} onChange={setFlow} />
      <FormError id={errorId} error={error} />
      <TextField id="signup-name" name="name" label="Full name" type="text" required maxLength={120} error={error} errorId={errorId} />
      <TextField
        id="signup-email"
        name="email"
        label={flow === "candidate" ? "Personal email" : "Work email"}
        type="email"
        required
        maxLength={254}
        error={error}
        errorId={errorId}
      />
      <TextField id="signup-phone" name="phone" label="Phone number" type="tel" required placeholder="+91 9876543210" error={error} errorId={errorId} />
      {flow === "staff" ? (
        <TextField
          id="signup-designation"
          name="designation"
          label="Role or designation"
          type="text"
          required
          maxLength={120}
          placeholder="HR Manager"
          error={error}
          errorId={errorId}
        />
      ) : null}
      <TextField
        id="signup-password"
        name="password"
        label="Password"
        type="password"
        required
        minLength={8}
        maxLength={128}
        autoComplete="new-password"
        error={error}
        errorId={errorId}
      />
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

/** Candidate and staff signup: details, then email code, then a confirmation with next steps. */
export function SignupForm() {
  const [startState, startAction, startPending] = useActionState(startSignupAction, null);
  const [verifyState, verifyAction, verifyPending] = useActionState(verifySignupOtpAction, null);
  useActionToast(startState);
  useActionToast(verifyState, "Account verified");

  if (verifyState?.ok) {
    const d = verifyState.data;
    return (
      <SignupDone
        message={d.message}
        redirectTo={d.redirectTo}
        showRegisterOrgLink={Boolean(d.showRegisterOrgLink)}
        waitingCount={d.waitingVerificationCount}
      />
    );
  }
  if (startState?.ok) {
    const warning = startState.data.collegeWarning;
    return (
      <OtpStep
        action={verifyAction}
        email={startState.data.email}
        message={startState.data.message}
        error={verifyState && !verifyState.ok ? verifyState.error : null}
        pending={verifyPending}
        idPrefix="signup"
        submitLabel="Verify email and create account"
        extra={
          warning ? (
            <div role="note" className="rounded-[4px] border border-pending bg-sheet p-3 text-[14px] text-pending">
              {warning}
            </div>
          ) : null
        }
      />
    );
  }
  return (
    <DetailsStep action={startAction} error={startState && !startState.ok ? startState.error : null} pending={startPending} />
  );
}
