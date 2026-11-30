"use client";

import Link from "next/link";
import { useActionState, useState } from "react";
import { useActionToast } from "@/components/ToastProvider";
import { startSignupAction, verifySignupOtpAction } from "@/server/actions/auth";

export function SignupForm() {
  const [flow, setFlow] = useState<"candidate" | "staff">("candidate");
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
        {typeof verifyState.data.waitingVerificationCount === "number" &&
        verifyState.data.waitingVerificationCount > 0 ? (
          <p className="text-[14px] text-ink">
            {verifyState.data.waitingVerificationCount} verification request
            {verifyState.data.waitingVerificationCount === 1 ? " is" : "s are"} waiting for your
            domain.
          </p>
        ) : null}
        <div className="flex flex-wrap gap-3">
          <Link
            href={verifyState.data.redirectTo}
            className="inline-flex min-h-11 items-center rounded-[4px] bg-stamp px-5 py-2 text-[14px] font-medium text-white"
          >
            Continue to log in
          </Link>
          {verifyState.data.showRegisterOrgLink ? (
            <Link
              href="/register-company"
              className="inline-flex min-h-11 items-center rounded-[4px] border border-rule bg-sheet px-5 py-2 text-[14px] font-medium text-ink"
            >
              Register your company
            </Link>
          ) : null}
        </div>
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

        {startState.data.collegeWarning ? (
          <div
            role="note"
            className="rounded-[4px] border border-pending bg-sheet p-3 text-[14px] text-pending"
          >
            {startState.data.collegeWarning}
          </div>
        ) : null}

        {verifyState && !verifyState.ok ? (
          <div
            role="alert"
            className="rounded-[4px] border border-rejected bg-sheet p-3 text-[14px] text-rejected"
          >
            {verifyState.error.message}
          </div>
        ) : null}

        <div>
          <label htmlFor="signup-otp" className="block text-[14px] font-medium text-ink">
            6-digit code
          </label>
          <input
            id="signup-otp"
            name="otp"
            type="text"
            inputMode="numeric"
            pattern="\d{6}"
            maxLength={6}
            required
            placeholder="123456"
            className="mt-1.5 block min-h-11 w-full rounded-[4px] border border-rule bg-sheet px-3 py-2 font-mono text-[16px] text-ink"
          />
        </div>

        <button
          type="submit"
          disabled={verifyPending}
          className="inline-flex min-h-11 items-center rounded-[4px] bg-stamp px-5 py-2 text-[14px] font-medium text-white hover:opacity-95 disabled:opacity-60"
        >
          {verifyPending ? "Verifying..." : "Verify email and create account"}
        </button>
      </form>
    );
  }

  return (
    <form action={startAction} className="space-y-4">
      <input type="hidden" name="flow" value={flow} />

      <fieldset className="space-y-2">
        <legend className="text-[14px] font-medium text-ink">How will you use Offerprint?</legend>
        <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
          <button
            type="button"
            onClick={() => setFlow("candidate")}
            aria-pressed={flow === "candidate"}
            className={`min-h-11 rounded-[4px] border px-3 py-2 text-left text-[14px] font-medium ${
              flow === "candidate"
                ? "border-stamp bg-paper text-stamp"
                : "border-rule bg-sheet text-ink"
            }`}
          >
            I&apos;m looking at offers
          </button>
          <button
            type="button"
            onClick={() => setFlow("staff")}
            aria-pressed={flow === "staff"}
            className={`min-h-11 rounded-[4px] border px-3 py-2 text-left text-[14px] font-medium ${
              flow === "staff"
                ? "border-stamp bg-paper text-stamp"
                : "border-rule bg-sheet text-ink"
            }`}
          >
            I hire for a company
          </button>
        </div>
      </fieldset>

      {startState && !startState.ok ? (
        <div
          role="alert"
          className="rounded-[4px] border border-rejected bg-sheet p-3 text-[14px] text-rejected"
        >
          {startState.error.message}
        </div>
      ) : null}

      <div>
        <label htmlFor="signup-name" className="block text-[14px] font-medium text-ink">
          Full name
        </label>
        <input
          id="signup-name"
          name="name"
          type="text"
          required
          maxLength={120}
          className="mt-1.5 block min-h-11 w-full rounded-[4px] border border-rule bg-sheet px-3 py-2 text-[14px] text-ink"
        />
      </div>

      <div>
        <label htmlFor="signup-email" className="block text-[14px] font-medium text-ink">
          {flow === "candidate" ? "Personal email" : "Work email"}
        </label>
        <input
          id="signup-email"
          name="email"
          type="email"
          required
          maxLength={254}
          className="mt-1.5 block min-h-11 w-full rounded-[4px] border border-rule bg-sheet px-3 py-2 text-[14px] text-ink"
        />
      </div>

      <div>
        <label htmlFor="signup-phone" className="block text-[14px] font-medium text-ink">
          Phone number
        </label>
        <input
          id="signup-phone"
          name="phone"
          type="tel"
          required
          placeholder="+91 9876543210"
          className="mt-1.5 block min-h-11 w-full rounded-[4px] border border-rule bg-sheet px-3 py-2 text-[14px] text-ink"
        />
      </div>

      {flow === "staff" ? (
        <div>
          <label htmlFor="signup-designation" className="block text-[14px] font-medium text-ink">
            Role or designation
          </label>
          <input
            id="signup-designation"
            name="designation"
            type="text"
            required
            maxLength={120}
            placeholder="HR Manager"
            className="mt-1.5 block min-h-11 w-full rounded-[4px] border border-rule bg-sheet px-3 py-2 text-[14px] text-ink"
          />
        </div>
      ) : null}

      <div>
        <label htmlFor="signup-password" className="block text-[14px] font-medium text-ink">
          Password
        </label>
        <input
          id="signup-password"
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
