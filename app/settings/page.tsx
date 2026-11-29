import { eq } from "drizzle-orm";
import { redirect } from "next/navigation";
import { AppHeader } from "@/components/AppHeader";
import { ExtraEmailsPanel } from "@/components/settings/ExtraEmailsPanel";
import { requireSession } from "@/server/auth/guards";
import { getDb } from "@/server/db";
import { userEmail } from "@/server/db/schema";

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

        <div className="mt-6">
          <ExtraEmailsPanel emails={emails} />
        </div>
      </main>
    </div>
  );
}
