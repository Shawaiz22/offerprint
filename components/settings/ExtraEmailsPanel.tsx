"use client";

import { useActionState } from "react";
import { useActionToast } from "@/components/ToastProvider";
import {
  removeExtraEmailAction,
  sendExtraEmailOtpAction,
  verifyExtraEmailOtpAction,
} from "@/server/actions/auth";

export interface EmailRow {
  id: string;
  email: string;
  kind: string;
  isPrimary: boolean;
}

export function ExtraEmailsPanel({ emails }: { emails: EmailRow[] }) {
  const [sendState, sendAction, sendPending] = useActionState(sendExtraEmailOtpAction, null);
  const [verifyState, verifyAction, verifyPending] = useActionState(verifyExtraEmailOtpAction, null);

  useActionToast(sendState);
  useActionToast(verifyState, "Email verified and linked");

  return (
    <div className="space-y-6">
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

      <section aria-labelledby="add-email-heading" className="rounded-[8px] border border-rule bg-sheet p-6">
        <h2 id="add-email-heading" className="text-[20px] font-semibold text-ink">
          Add an extra email
        </h2>
        <p className="mt-1 text-[14px] text-muted-ink">
          Add your college email to link campus offers. You can remove it at any time.
        </p>

        {verifyState?.ok ? (
          <div className="mt-4 space-y-2">
            <div
              role="status"
              className="rounded-[4px] border border-verified bg-sheet p-3 text-[14px] text-verified"
            >
              {verifyState.data.message}
            </div>
            {verifyState.data.collegeNotice ? (
              <div
                role="note"
                className="rounded-[4px] border border-pending bg-sheet p-3 text-[14px] text-pending"
              >
                {verifyState.data.collegeNotice}
              </div>
            ) : null}
          </div>
        ) : null}

        {sendState?.ok && !verifyState?.ok ? (
          <form action={verifyAction} className="mt-4 space-y-4">
            <input type="hidden" name="email" value={sendState.data.email} />
            <div
              role="status"
              className="rounded-[4px] border border-rule bg-paper p-3 text-[14px] text-ink"
            >
              {sendState.data.message}
            </div>
            {verifyState && !verifyState.ok ? (
              <div
                role="alert"
                className="rounded-[4px] border border-rejected bg-sheet p-3 text-[14px] text-rejected"
              >
                {verifyState.error.message}
              </div>
            ) : null}
            <div>
              <label htmlFor="extra-otp" className="block text-[14px] font-medium text-ink">
                6-digit code
              </label>
              <input
                id="extra-otp"
                name="otp"
                type="text"
                inputMode="numeric"
                pattern="\d{6}"
                maxLength={6}
                required
                className="mt-1.5 block min-h-11 w-full max-w-xs rounded-[4px] border border-rule bg-sheet px-3 py-2 font-mono text-[16px] text-ink"
              />
            </div>
            <button
              type="submit"
              disabled={verifyPending}
              className="inline-flex min-h-11 items-center rounded-[4px] bg-stamp px-5 py-2 text-[14px] font-medium text-white"
            >
              {verifyPending ? "Verifying..." : "Verify email"}
            </button>
          </form>
        ) : (
          <form action={sendAction} className="mt-4 space-y-4">
            {sendState && !sendState.ok ? (
              <div
                role="alert"
                className="rounded-[4px] border border-rejected bg-sheet p-3 text-[14px] text-rejected"
              >
                {sendState.error.message}
              </div>
            ) : null}
            <div>
              <label htmlFor="extra-email" className="block text-[14px] font-medium text-ink">
                Email address
              </label>
              <input
                id="extra-email"
                name="email"
                type="email"
                required
                maxLength={254}
                placeholder="you@college.ac.in"
                className="mt-1.5 block min-h-11 w-full max-w-md rounded-[4px] border border-rule bg-sheet px-3 py-2 text-[14px] text-ink"
              />
            </div>
            <button
              type="submit"
              disabled={sendPending}
              className="inline-flex min-h-11 items-center rounded-[4px] bg-stamp px-5 py-2 text-[14px] font-medium text-white"
            >
              {sendPending ? "Sending..." : "Send verification code"}
            </button>
          </form>
        )}
      </section>
    </div>
  );
}
