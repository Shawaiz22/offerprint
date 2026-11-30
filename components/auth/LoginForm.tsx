"use client";

import Link from "next/link";
import { useActionState } from "react";
import { FormError, TextField } from "@/components/forms/TextField";
import { useActionToast } from "@/components/ToastProvider";
import { loginAction } from "@/server/actions/auth/session";

/** Email and password login; an optional next path returns the user to where they were headed. */
export function LoginForm({ nextPath }: { nextPath?: string }) {
  const [state, action, pending] = useActionState(loginAction, null);
  useActionToast(state);
  const error = state && !state.ok ? state.error : null;
  const errorId = "login-error";

  return (
    <form action={action} className="space-y-4">
      {nextPath ? <input type="hidden" name="next" value={nextPath} /> : null}
      <FormError id={errorId} error={error} />
      <TextField id="login-email" name="email" label="Email address" type="email" required autoComplete="email" error={error} errorId={errorId} />
      <TextField
        id="login-password"
        name="password"
        label="Password"
        type="password"
        required
        autoComplete="current-password"
        error={error}
        errorId={errorId}
      />
      <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
        <button
          type="submit"
          disabled={pending}
          className="inline-flex min-h-11 items-center rounded-[4px] bg-stamp px-5 py-2 text-[14px] font-medium text-white hover:opacity-95 disabled:opacity-60"
        >
          {pending ? "Logging in..." : "Log in"}
        </button>
        <Link href="/reset-password" className="text-[14px] text-stamp underline">
          Forgot password?
        </Link>
      </div>
    </form>
  );
}
