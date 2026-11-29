import { desc, eq } from "drizzle-orm";
import { AppHeader } from "@/components/AppHeader";
import { requireSession } from "@/server/auth/guards";
import { getDb } from "@/server/db";
import { notification } from "@/server/db/schema";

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
      <main id="main-content" className="mx-auto max-w-3xl px-4 py-8 sm:px-6">
        <h1 className="text-[25px] font-semibold text-ink">Notifications</h1>
        {items.length === 0 ? (
          <p className="mt-4 rounded-[8px] border border-rule bg-sheet p-5 text-[14px] text-muted-ink">
            No notifications yet.
          </p>
        ) : (
          <ul className="mt-4 space-y-2">
            {items.map((item) => (
              <li key={item.id} className="rounded-[8px] border border-rule bg-sheet p-4 text-[14px]">
                <p className="font-medium text-ink">{item.title}</p>
                <p className="mt-1 text-muted-ink">{item.body}</p>
              </li>
            ))}
          </ul>
        )}
      </main>
    </div>
  );
}
