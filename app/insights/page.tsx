import { AppHeader } from "@/components/AppHeader";
import { requireSession } from "@/server/auth/guards";

export default async function InsightsPlaceholderPage() {
  const session = await requireSession();
  return (
    <div className="min-h-screen bg-paper text-ink">
      <AppHeader session={session} />
      <main id="main-content" className="mx-auto max-w-5xl px-4 py-8 sm:px-6">
        <h1 className="text-[25px] font-semibold text-ink">Insights</h1>
        <p className="mt-2 text-[14px] text-muted-ink">
          Verified offer aggregates appear once groups reach 3 or more offers.
        </p>
      </main>
    </div>
  );
}
