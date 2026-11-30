"use client";

import Link from "next/link";
import { useActionState } from "react";
import { useActionToast } from "@/components/ToastProvider";
import { requestPasswordResetAction, resetPasswordAction } from "@/server/actions/auth/session";

export function ResetPasswordForm() {
  const [reqState, reqAction, reqPending] = useActionState(requestPasswordResetAction, null);
  const [resetState, resetAction, resetPending] = useActionState(resetPasswordAction, null);

  useActionToast(reqState);
  useActionToast(resetState, "Password updated");

  if (resetState?.ok) {
    return (
      <div className="space-y-4">
        <div
          role="status"
          className="rounded-[4px] border border-verified bg-sheet p-4 text-[14px] text-verified"
        >
          {resetState.data.message}
        </div>
        <Link
          href="/login"
          className="inline-flex min-h-11 items-center rounded-[4px] bg-stamp px-5 py-2 text-[14px] font-medium text-white"
        >
          Log in
        </Link>
      </div>
    );
  }

  if (reqState?.ok) {
    return (
      <form action={resetAction} className="space-y-4">
        <input type="hidden" name="email" value={reqState.data.email} />

        <div
          role="status"
          className="rounded-[4px] border border-rule bg-paper p-3 text-[14px] text-ink"
        >
          {reqState.data.message}
        </div>

        {resetState && !resetState.ok ? (
          <div
            role="alert"
            className="rounded-[4px] border border-rejected bg-sheet p-3 text-[14px] text-rejected"
          >
            {resetState.error.message}
          </div>
        ) : null}

        <div>
          <label htmlFor="reset-otp" className="block text-[14px] font-medium text-ink">
            6-digit code
          </label>
          <input
            id="reset-otp"
            name="otp"
            type="text"
            inputMode="numeric"
            pattern="\d{6}"
            maxLength={6}
            required
            className="mt-1.5 block min-h-11 w-full rounded-[4px] border border-rule bg-sheet px-3 py-2 font-mono text-[16px] text-ink"
          />
        </div>

        <div>
          <label htmlFor="reset-new-password" className="block text-[14px] font-medium text-ink">
            New password
          </label>
          <input
            id="reset-new-password"
            name="password"
            type="password"
            required
            minLength={8}
            maxLength={128}
            className="mt-1.5 block min-h-11 w-full rounded-[4px] border border-rule bg-sheet px-3 py-2 text-[14px] text-ink"
          />
        </div>

        <button
          type="submit"
          disabled={resetPending}
          className="inline-flex min-h-11 items-center rounded-[4px] bg-stamp px-5 py-2 text-[14px] font-medium text-white hover:opacity-95 disabled:opacity-60"
        >
          {resetPending ? "Updating..." : "Update password"}
        </button>
      </form>
    );
  }

  return (
    <form action={reqAction} className="space-y-4">
      {reqState && !reqState.ok ? (
        <div
          role="alert"
          className="rounded-[4px] border border-rejected bg-sheet p-3 text-[14px] text-rejected"
        >
          {reqState.error.message}
        </div>
      ) : null}

      <div>
        <label htmlFor="reset-email" className="block text-[14px] font-medium text-ink">
          Email address
        </label>
        <input
          id="reset-email"
          name="email"
          type="email"
          required
          maxLength={254}
          className="mt-1.5 block min-h-11 w-full rounded-[4px] border border-rule bg-sheet px-3 py-2 text-[14px] text-ink"
        />
      </div>

      <button
        type="submit"
        disabled={reqPending}
        className="inline-flex min-h-11 items-center rounded-[4px] bg-stamp px-5 py-2 text-[14px] font-medium text-white hover:opacity-95 disabled:opacity-60"
      >
        {reqPending ? "Sending code..." : "Send reset code"}
      </button>
    </form>
  );
}
