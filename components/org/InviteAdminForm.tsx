"use client";

import { useActionState } from "react";
import { useActionToast } from "@/components/ToastProvider";
import { inviteAdminAction } from "@/server/actions/org/team";

export function InviteAdminForm({ primaryDomain }: { primaryDomain: string }) {
  const [state, action, pending] = useActionState(inviteAdminAction, null);
  useActionToast(state, "Admin invite sent");

  return (
    <form action={action} className="space-y-3">
      {state && !state.ok ? (
        <div
          role="alert"
          className="rounded-[4px] border border-rejected bg-sheet p-3 text-[14px] text-rejected"
        >
          {state.error.message}
        </div>
      ) : null}
      {state?.ok ? (
        <div
          role="status"
          className="rounded-[4px] border border-verified bg-sheet p-3 text-[14px] text-verified"
        >
          {state.data.message}
        </div>
      ) : null}

      <div className="flex flex-wrap items-end gap-3">
        <div className="flex-1 min-w-[220px]">
          <label htmlFor="invite-admin-email" className="block text-[14px] font-medium text-ink">
            Colleague email (@{primaryDomain})
          </label>
          <input
            id="invite-admin-email"
            name="email"
            type="email"
            required
            placeholder={`colleague@${primaryDomain}`}
            className="mt-1.5 block min-h-11 w-full rounded-[4px] border border-rule bg-sheet px-3 py-2 text-[14px] text-ink"
          />
        </div>
        <button
          type="submit"
          disabled={pending}
          className="inline-flex min-h-11 items-center rounded-[4px] bg-stamp px-4 py-2 text-[14px] font-medium text-white"
        >
          {pending ? "Adding admin..." : "Make admin"}
        </button>
      </div>
    </form>
  );
}
