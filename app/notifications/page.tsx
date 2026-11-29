import { desc, eq } from "drizzle-orm";
import Link from "next/link";
import { AppHeader } from "@/components/AppHeader";
import { EmptyPrintState } from "@/components/EmptyPrintState";
import { PageHeader } from "@/components/PageHeader";
import { formatIstDate } from "@/lib/format";
import { markAllNotificationsReadAction } from "@/server/actions/deletion";
import { requireSession } from "@/server/auth/guards";
import { getDb } from "@/server/db";
import { notification } from "@/server/db/schema";

export const instant = false;

export default async function NotificationsPage() {
  const session = await requireSession();
  const db = getDb();
  const items = await db
    .select()
    .from(notification)
    .where(eq(notification.userId, session.user.id))
    .orderBy(desc(notification.createdAt))
    .limit(20);

  return (
    <div className="min-h-screen bg-paper text-ink">
      <AppHeader session={session} />
      <main id="main-content" className="mx-auto max-w-3xl space-y-4 px-4 py-8 sm:px-6">
        <PageHeader
          title="Notifications"
          subtitle="Updates on offers, verifications, consent requests, and cases."
          actions={
            items.some((i) => i.readAt === null) ? (
              <form
                action={async () => {
                  "use server";
                  await markAllNotificationsReadAction();
                }}
              >
                <button
                  type="submit"
                  className="inline-flex min-h-11 items-center rounded-[4px] border border-rule bg-sheet px-4 py-1.5 text-[14px] font-medium text-ink hover:bg-paper"
                >
                  Mark all read
                </button>
              </form>
            ) : null
          }
        />

        {items.length === 0 ? (
          <EmptyPrintState
            title="No notifications yet"
            description="You will be notified here when offers are issued, checked, or requested."
          />
        ) : (
          <ul className="space-y-2">
            {items.map((item) => (
              <li
                key={item.id}
                className={`rounded-[8px] border bg-sheet p-4 text-[14px] ${
                  item.readAt === null ? "border-stamp" : "border-rule"
                }`}
              >
                <div className="flex flex-wrap justify-between gap-2">
                  <Link href={item.href} className="font-medium text-stamp underline">
                    {item.title}
                  </Link>
                  <span className="text-[12.8px] text-muted-ink">
                    {formatIstDate(item.createdAt)}
                  </span>
                </div>
                <p className="mt-1 text-muted-ink">{item.body}</p>
              </li>
            ))}
          </ul>
        )}
      </main>
    </div>
  );
}
