import { AppHeader } from "@/components/AppHeader";
import { ReportFraudForm } from "@/components/fraud/ReportFraudForm";
import { requireSession } from "@/server/auth/guards";

export const instant = false;

export default async function ReportFraudPage() {
  const session = await requireSession();
  return (
    <div className="min-h-screen bg-paper text-ink">
      <AppHeader session={session} />
      <main id="main-content" className="mx-auto max-w-2xl space-y-6 px-4 py-8 sm:px-6">
        <div>
          <h1 className="text-[25px] font-semibold text-ink">Report a misleading or fake offer</h1>
          <p className="mt-1 text-[14px] text-muted-ink">
            Reports are reviewed by a platform admin with evidence and a response window.
          </p>
        </div>

        <div className="rounded-[8px] border border-rule bg-sheet p-6">
          <ReportFraudForm />
        </div>
      </main>
    </div>
  );
}
