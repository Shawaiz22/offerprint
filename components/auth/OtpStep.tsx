import type { ReactNode } from "react";
import { FormError, TextField, type FormErrorInfo } from "@/components/forms/TextField";

/** Second signup step: asks for the emailed 6-digit code and submits it with the email. */
export function OtpStep({
  action,
  email,
  message,
  error,
  pending,
  idPrefix,
  submitLabel,
  extra,
}: {
  action: (formData: FormData) => void;
  email: string;
  message: string;
  error: FormErrorInfo | null;
  pending: boolean;
  idPrefix: string;
  submitLabel: string;
  extra?: ReactNode;
}) {
  const errorId = `${idPrefix}-otp-error`;
  return (
    <form action={action} className="space-y-4">
      <input type="hidden" name="email" value={email} />
      <div role="status" className="rounded-[4px] border border-rule bg-paper p-3 text-[14px] text-ink">
        {message}
      </div>
      {extra}
      <FormError id={errorId} error={error} />
      <TextField
        id={`${idPrefix}-otp`}
        name="otp"
        label="6-digit code"
        type="text"
        inputMode="numeric"
        autoComplete="one-time-code"
        pattern="\d{6}"
        maxLength={6}
        required
        mono
        error={error}
        errorId={errorId}
      />
      <button
        type="submit"
        disabled={pending}
        className="inline-flex min-h-11 items-center rounded-[4px] bg-stamp px-5 py-2 text-[14px] font-medium text-white hover:opacity-95 disabled:opacity-60"
      >
        {pending ? "Verifying..." : submitLabel}
      </button>
    </form>
  );
}
