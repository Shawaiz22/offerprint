import { eq } from "drizzle-orm";
import { redirect } from "next/navigation";
import { AppHeader } from "@/components/AppHeader";
import { ExtraEmailsPanel } from "@/components/settings/ExtraEmailsPanel";
import { formatIstDate } from "@/lib/format";
import {
  cancelAccountDeletionAction,
  requestAccountDeletionAction,
} from "@/server/actions/deletion";
import { requireSession } from "@/server/auth/guards";
import { getDb } from "@/server/db";
import { userEmail } from "@/server/db/schema";

export const instant = false;

export default async function SettingsPage() {
  const session = await requireSession();
  if (session.user.kind !== "candidate") {
    redirect("/dashboard");
  }

  const db = getDb();
  const rows = await db
    .select({
      id: userEmail.id,
      email: userEmail.email,
      kind: userEmail.kind,
    })
    .from(userEmail)
    .where(eq(userEmail.userId, session.user.id));

  const emails = rows.map((row) => ({
    ...row,
    isPrimary: row.email === session.user.email,
  }));

  return (
    <div className="min-h-screen bg-paper text-ink">
      <AppHeader session={session} />
      <main id="main-content" className="mx-auto max-w-3xl px-4 py-8 sm:px-6">
        <h1 className="text-[25px] font-semibold text-ink">Account settings</h1>
        <p className="mt-1 text-[14px] text-muted-ink">
          Manage your verified email addresses.
        </p>

        <div className="mt-6 space-y-6">
          <ExtraEmailsPanel emails={emails} />

          <section
            aria-labelledby="deletion-heading"
            className="rounded-[8px] border border-rule bg-sheet p-6 space-y-3 text-[14px]"
          >
            <h2 id="deletion-heading" className="text-[20px] font-semibold text-ink">
              Delete account (DPDP Act right to erasure)
            </h2>
            <p className="text-muted-ink">
              Deletion runs after a 7-day grace period. Uploaded documents and email addresses are
              deleted, shares are revoked, and offer records are anonymized while keeping aggregate
              counts intact.
            </p>
            {session.user.deletionScheduledAt ? (
              <div className="space-y-3">
                <p className="font-medium text-pending">
                  Scheduled for {formatIstDate(session.user.deletionScheduledAt)}.
                </p>
                <form
                  action={async () => {
                    "use server";
                    await cancelAccountDeletionAction();
                  }}
                >
                  <button
                    type="submit"
                    className="inline-flex min-h-11 items-center rounded-[4px] border border-rule bg-sheet px-4 py-2 font-medium text-ink"
                  >
                    Cancel scheduled deletion
                  </button>
                </form>
              </div>
            ) : (
              <form
                action={async () => {
                  "use server";
                  await requestAccountDeletionAction();
                }}
              >
                <button
                  type="submit"
                  className="inline-flex min-h-11 items-center rounded-[4px] border border-rejected bg-sheet px-4 py-2 font-medium text-rejected"
                >
                  Request account deletion
                </button>
              </form>
            )}
          </section>
        </div>
      </main>
    </div>
  );
}
