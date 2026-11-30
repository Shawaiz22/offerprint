"use client";

import Link from "next/link";
import { useActionState } from "react";
import { useActionToast } from "@/components/ToastProvider";
import { startSignupAction, verifySignupOtpAction } from "@/server/actions/auth";

export function RegisterCompanyForm() {
  const [startState, startAction, startPending] = useActionState(startSignupAction, null);
  const [verifyState, verifyAction, verifyPending] = useActionState(verifySignupOtpAction, null);

  useActionToast(startState);
  useActionToast(verifyState, "Account verified");

  if (verifyState?.ok) {
    return (
      <div className="space-y-4">
        <div
          role="status"
          className="rounded-[4px] border border-verified bg-sheet p-4 text-[14px] text-verified"
        >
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
      <form action={verifyAction} className="space-y-4">
        <input type="hidden" name="email" value={startState.data.email} />

        <div
          role="status"
          className="rounded-[4px] border border-rule bg-paper p-3 text-[14px] text-ink"
        >
          {startState.data.message}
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
          <label htmlFor="org-otp" className="block text-[14px] font-medium text-ink">
            6-digit code
          </label>
          <input
            id="org-otp"
            name="otp"
            type="text"
            inputMode="numeric"
            pattern="\d{6}"
            maxLength={6}
            required
            className="mt-1.5 block min-h-11 w-full rounded-[4px] border border-rule bg-sheet px-3 py-2 font-mono text-[16px] text-ink"
          />
        </div>

        <button
          type="submit"
          disabled={verifyPending}
          className="inline-flex min-h-11 items-center rounded-[4px] bg-stamp px-5 py-2 text-[14px] font-medium text-white hover:opacity-95 disabled:opacity-60"
        >
          {verifyPending ? "Verifying..." : "Verify email and continue"}
        </button>
      </form>
    );
  }

  return (
    <form action={startAction} className="space-y-4">
      <input type="hidden" name="flow" value="org" />

      {startState && !startState.ok ? (
        <div
          role="alert"
          className="rounded-[4px] border border-rejected bg-sheet p-3 text-[14px] text-rejected"
        >
          {startState.error.message}
        </div>
      ) : null}

      <div>
        <label htmlFor="org-type" className="block text-[14px] font-medium text-ink">
          Organization type
        </label>
        <select
          id="org-type"
          name="orgType"
          required
          defaultValue="company"
          className="mt-1.5 block min-h-11 w-full rounded-[4px] border border-rule bg-sheet px-3 py-2 text-[14px] text-ink"
        >
          <option value="company">Company (issues its own offers)</option>
          <option value="agency">Recruitment agency</option>
          <option value="institution">College or university placement cell</option>
        </select>
      </div>

      <div>
        <label htmlFor="org-display-name" className="block text-[14px] font-medium text-ink">
          Organization name
        </label>
        <input
          id="org-display-name"
          name="orgDisplayName"
          type="text"
          required
          maxLength={200}
          placeholder="Nimbus Ledger Pvt Ltd"
          className="mt-1.5 block min-h-11 w-full rounded-[4px] border border-rule bg-sheet px-3 py-2 text-[14px] text-ink"
        />
      </div>

      <div>
        <label htmlFor="org-user-name" className="block text-[14px] font-medium text-ink">
          Your full name
        </label>
        <input
          id="org-user-name"
          name="name"
          type="text"
          required
          maxLength={120}
          className="mt-1.5 block min-h-11 w-full rounded-[4px] border border-rule bg-sheet px-3 py-2 text-[14px] text-ink"
        />
      </div>

      <div>
        <label htmlFor="org-work-email" className="block text-[14px] font-medium text-ink">
          Work email (on your organization&apos;s domain)
        </label>
        <input
          id="org-work-email"
          name="email"
          type="email"
          required
          maxLength={254}
          className="mt-1.5 block min-h-11 w-full rounded-[4px] border border-rule bg-sheet px-3 py-2 text-[14px] text-ink"
        />
      </div>

      <div>
        <label htmlFor="org-phone" className="block text-[14px] font-medium text-ink">
          Phone number
        </label>
        <input
          id="org-phone"
          name="phone"
          type="tel"
          required
          placeholder="+91 9876543210"
          className="mt-1.5 block min-h-11 w-full rounded-[4px] border border-rule bg-sheet px-3 py-2 text-[14px] text-ink"
        />
      </div>

      <div>
        <label htmlFor="org-designation" className="block text-[14px] font-medium text-ink">
          Designation
        </label>
        <input
          id="org-designation"
          name="designation"
          type="text"
          required
          maxLength={120}
          placeholder="Head of People"
          className="mt-1.5 block min-h-11 w-full rounded-[4px] border border-rule bg-sheet px-3 py-2 text-[14px] text-ink"
        />
      </div>

      <div>
        <label htmlFor="org-password" className="block text-[14px] font-medium text-ink">
          Password
        </label>
        <input
          id="org-password"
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
        disabled={startPending}
        className="inline-flex min-h-11 items-center rounded-[4px] bg-stamp px-5 py-2 text-[14px] font-medium text-white hover:opacity-95 disabled:opacity-60"
      >
        {startPending ? "Sending code..." : "Send verification code"}
      </button>
    </form>
  );
}
