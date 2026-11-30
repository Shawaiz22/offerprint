"use client";

import { useActionState } from "react";
import { FormError, TextField, type FormErrorInfo } from "@/components/forms/TextField";
import { useActionToast } from "@/components/ToastProvider";
import {
  removeExtraEmailAction,
  sendExtraEmailOtpAction,
  verifyExtraEmailOtpAction,
} from "@/server/actions/auth/extra-email";

export interface EmailRow {
  id: string;
  email: string;
  kind: string;
  isPrimary: boolean;
}

const PRIMARY_BUTTON =
  "inline-flex min-h-11 items-center rounded-[4px] bg-stamp px-5 py-2 text-[14px] font-medium text-white";

function LinkedEmails({ emails }: { emails: EmailRow[] }) {
  return (
    <section aria-labelledby="linked-emails-heading" className="rounded-[8px] border border-rule bg-sheet p-6">
      <h2 id="linked-emails-heading" className="text-[20px] font-semibold text-ink">
        Linked email addresses
      </h2>
      <p className="mt-1 text-[14px] text-muted-ink">
        Offers sent to any of your verified emails appear in your account automatically.
      </p>
      <ul className="mt-4 divide-y divide-rule border-t border-b border-rule">
        {emails.map((item) => (
          <li key={item.id} className="flex flex-wrap items-center justify-between gap-3 py-3">
            <div>
              <p className="text-[14px] font-medium text-ink">{item.email}</p>
              <p className="text-[12.8px] text-muted-ink">
                {item.isPrimary ? "Primary login email" : `Verified ${item.kind} email`}
              </p>
            </div>
            {!item.isPrimary ? (
              <form
                action={async (fd) => {
                  await removeExtraEmailAction(fd);
                }}
              >
                <input type="hidden" name="emailId" value={item.id} />
                <button
                  type="submit"
                  className="inline-flex min-h-11 items-center rounded-[4px] border border-rule bg-sheet px-3 py-1.5 text-[14px] font-medium text-rejected hover:bg-paper"
                >
                  Remove
                </button>
              </form>
            ) : null}
          </li>
        ))}
      </ul>
    </section>
  );
}

function LinkedNotice({ message, collegeNotice }: { message: string; collegeNotice?: string | null }) {
  return (
    <div className="mt-4 space-y-2">
      <div role="status" className="rounded-[4px] border border-verified bg-sheet p-3 text-[14px] text-verified">
        {message}
      </div>
      {collegeNotice ? (
        <div role="note" className="rounded-[4px] border border-pending bg-sheet p-3 text-[14px] text-pending">
          {collegeNotice}
        </div>
      ) : null}
    </div>
  );
}

function VerifyCodeForm({
  action,
  pending,
  email,
  message,
  error,
}: {
  action: (formData: FormData) => void;
  pending: boolean;
  email: string;
  message: string;
  error: FormErrorInfo | null;
}) {
  return (
    <form action={action} className="mt-4 space-y-4">
      <input type="hidden" name="email" value={email} />
      <div role="status" className="rounded-[4px] border border-rule bg-paper p-3 text-[14px] text-ink">
        {message}
      </div>
      <FormError id="extra-otp-error" error={error} />
      <TextField
        id="extra-otp"
        name="otp"
        label="6-digit code"
        type="text"
        inputMode="numeric"
        pattern="\d{6}"
        maxLength={6}
        required
        mono
        wrapperClassName="max-w-xs"
        error={error}
        errorId="extra-otp-error"
      />
      <button type="submit" disabled={pending} className={PRIMARY_BUTTON}>
        {pending ? "Verifying..." : "Verify email"}
      </button>
    </form>
  );
}

function SendCodeForm({
  action,
  pending,
  error,
}: {
  action: (formData: FormData) => void;
  pending: boolean;
  error: FormErrorInfo | null;
}) {
  return (
    <form action={action} className="mt-4 space-y-4">
      <FormError id="extra-email-error" error={error} />
      <TextField
        id="extra-email"
        name="email"
        label="Email address"
        type="email"
        required
        maxLength={254}
        placeholder="you@college.ac.in"
        wrapperClassName="max-w-md"
        error={error}
        errorId="extra-email-error"
      />
      <button type="submit" disabled={pending} className={PRIMARY_BUTTON}>
        {pending ? "Sending..." : "Send verification code"}
      </button>
    </form>
  );
}

/** Adds an extra email in two steps: send a code, then verify it to link the address. */
function AddEmailSection() {
  const [sendState, sendAction, sendPending] = useActionState(sendExtraEmailOtpAction, null);
  const [verifyState, verifyAction, verifyPending] = useActionState(verifyExtraEmailOtpAction, null);
  useActionToast(sendState);
  useActionToast(verifyState, "Email verified and linked");

  return (
    <section aria-labelledby="add-email-heading" className="rounded-[8px] border border-rule bg-sheet p-6">
      <h2 id="add-email-heading" className="text-[20px] font-semibold text-ink">
        Add an extra email
      </h2>
      <p className="mt-1 text-[14px] text-muted-ink">
        Add your college email to link campus offers. You can remove it at any time.
      </p>
      {verifyState?.ok ? (
        <LinkedNotice message={verifyState.data.message} collegeNotice={verifyState.data.collegeNotice} />
      ) : null}
      {sendState?.ok && !verifyState?.ok ? (
        <VerifyCodeForm
          action={verifyAction}
          pending={verifyPending}
          email={sendState.data.email}
          message={sendState.data.message}
          error={verifyState && !verifyState.ok ? verifyState.error : null}
        />
      ) : (
        <SendCodeForm action={sendAction} pending={sendPending} error={sendState && !sendState.ok ? sendState.error : null} />
      )}
    </section>
  );
}

/** Settings panel listing linked emails and letting the user link another verified one. */
export function ExtraEmailsPanel({ emails }: { emails: EmailRow[] }) {
  return (
    <div className="space-y-6">
      <LinkedEmails emails={emails} />
      <AddEmailSection />
    </div>
  );
}
