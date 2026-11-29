import Link from "next/link";
import { redirect } from "next/navigation";
import { AppHeader } from "@/components/AppHeader";
import { requireSession } from "@/server/auth/guards";
import { runFullAuditChainCheck } from "@/server/queries/insights";

export const instant = false;

export default async function AdminAuditCheckPage() {
  const session = await requireSession();
  if (session.user.kind !== "platform_admin") {
    redirect("/dashboard");
  }

  const result = await runFullAuditChainCheck();

  return (
    <div className="min-h-screen bg-paper text-ink">
      <AppHeader session={session} />
      <main id="main-content" className="mx-auto max-w-3xl space-y-6 px-4 py-8 sm:px-6">
        <div className="flex items-center justify-between">
          <h1 className="text-[25px] font-semibold text-ink">Audit chain verification</h1>
          <Link href="/admin" className="text-[14px] text-stamp underline">
            Back to admin queues
          </Link>
        </div>

        <section className="rounded-[8px] border border-rule bg-sheet p-6">
          {result.ok ? (
            <div role="status" className="space-y-1">
              <p className="text-[20px] font-semibold text-verified">OK — Audit chain is intact</p>
              <p className="text-[14px] text-muted-ink tabular-nums">
                Verified {result.checkedCount} audit entries in sequence.
              </p>
            </div>
          ) : (
            <div role="alert" className="space-y-1">
              <p className="text-[20px] font-semibold text-rejected">
                Broken at seq #{result.brokenSeq}
              </p>
              <p className="text-[14px] text-ink">{result.reason}</p>
            </div>
          )}
        </section>
      </main>
    </div>
  );
}
