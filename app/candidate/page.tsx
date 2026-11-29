import Link from "next/link";
import { AppHeader } from "@/components/AppHeader";
import { requireSession } from "@/server/auth/guards";

export default async function CandidateWorkspacePage() {
  const session = await requireSession();
  return (
    <div className="min-h-screen bg-paper text-ink">
      <AppHeader session={session} />
      <main id="main-content" className="mx-auto max-w-4xl px-4 py-8 sm:px-6">
        <h1 className="text-[25px] font-semibold text-ink">Your offers</h1>
        <div className="mt-6 rounded-[8px] border border-rule bg-sheet p-6 text-[14px]">
          <p className="text-muted-ink">
            No offers yet. Upload a letter you received, or wait for a company to send one to{" "}
            {session.user.email}.
          </p>
          <div className="mt-4">
            <Link
              href="/settings"
              className="inline-flex min-h-11 items-center rounded-[4px] border border-rule bg-sheet px-4 py-2 font-medium text-ink"
            >
              Manage linked emails
            </Link>
          </div>
        </div>
      </main>
    </div>
  );
}
