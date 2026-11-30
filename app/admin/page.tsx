import Link from "next/link";
import { redirect } from "next/navigation";
import { AdminTrendsChart } from "@/components/admin/AdminTrendsChart";
import {
  ChangeRequestQueue,
  ClaimQueue,
  FraudCaseQueue,
  QueueCounts,
} from "@/components/admin/AdminQueueSections";
import { AppHeader } from "@/components/AppHeader";
import { PageHeader } from "@/components/PageHeader";
import { requireSession } from "@/server/auth/guards";
import { getPlatformStats } from "@/server/queries/insights";
import { loadAdminQueues } from "./queue-data";

export const instant = false;

export default async function AdminPage() {
  const session = await requireSession();
  if (session.user.kind !== "platform_admin") {
    redirect("/dashboard");
  }

  const [{ claims, changeRequests, cases }, platformStats] = await Promise.all([
    loadAdminQueues(),
    getPlatformStats(),
  ]);

  return (
    <div className="min-h-screen bg-paper text-ink">
      <AppHeader session={session} />
      <main id="main-content" className="mx-auto max-w-5xl space-y-8 px-4 py-8 sm:px-6">
        <PageHeader
          title="Platform admin register"
          subtitle="Organization claims, locked-field change requests, fraud cases, appeals, and audit chain."
          actions={
            <Link
              href="/admin/audit"
              className="inline-flex min-h-11 items-center rounded-[4px] border border-rule bg-sheet px-4 py-2 text-[14px] font-medium text-stamp underline hover:bg-paper"
            >
              Run audit chain check
            </Link>
          }
        />
        <QueueCounts cases={cases.length} claims={claims.length} changes={changeRequests.length} />
        <FraudCaseQueue cases={cases} />
        <ClaimQueue claims={claims} />
        <ChangeRequestQueue changes={changeRequests} />

        <section aria-labelledby="admin-trends-heading" className="rounded-[8px] border border-rule bg-sheet p-6 space-y-4">
          <h2 id="admin-trends-heading" className="text-[20px] font-semibold text-ink">
            Verified vs withdrawn offers by organization
          </h2>
          <AdminTrendsChart
            data={platformStats.map((s) => ({
              orgName: s.orgName,
              verifiedCount: s.verifiedCount,
              withdrawnCount: s.withdrawnCount,
            }))}
          />
        </section>
      </main>
    </div>
  );
}
