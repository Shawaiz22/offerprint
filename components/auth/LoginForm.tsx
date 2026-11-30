"use client";

import Link from "next/link";
import { useActionState } from "react";
import { useActionToast } from "@/components/ToastProvider";
import { loginAction } from "@/server/actions/auth";

export function LoginForm({ nextPath }: { nextPath?: string }) {
  const [state, action, pending] = useActionState(loginAction, null);
  useActionToast(state);

  return (
    <form action={action} className="space-y-4">
      {nextPath ? <input type="hidden" name="next" value={nextPath} /> : null}

      {state && !state.ok ? (
        <div
          role="alert"
          className="rounded-[4px] border border-rejected bg-sheet p-3 text-[14px] text-rejected"
        >
          {state.error.message}
        </div>
      ) : null}

      <div>
        <label htmlFor="login-email" className="block text-[14px] font-medium text-ink">
          Email address
        </label>
        <input
          id="login-email"
          name="email"
          type="email"
          required
          autoComplete="email"
          className="mt-1.5 block min-h-11 w-full rounded-[4px] border border-rule bg-sheet px-3 py-2 text-[14px] text-ink"
        />
      </div>

      <div>
        <label htmlFor="login-password" className="block text-[14px] font-medium text-ink">
          Password
        </label>
        <input
          id="login-password"
          name="password"
          type="password"
          required
          autoComplete="current-password"
          className="mt-1.5 block min-h-11 w-full rounded-[4px] border border-rule bg-sheet px-3 py-2 text-[14px] text-ink"
        />
      </div>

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
