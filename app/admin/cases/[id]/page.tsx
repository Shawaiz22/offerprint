import { eq } from "drizzle-orm";
import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { AdminCaseDecisionForm } from "@/components/admin/AdminCaseDecisionForm";
import {
  AppealReviewSection,
  CaseAssistantSection,
  CaseDetailsSection,
  EvidenceSection,
} from "@/components/admin/AdminCaseSections";
import { AppHeader } from "@/components/AppHeader";
import { PageHeader } from "@/components/PageHeader";
import { requireSession } from "@/server/auth/guards";
import { getDb } from "@/server/db";
import { caseEvidence, fraudCase } from "@/server/db/schema";

export const instant = false;

export default async function AdminCaseDetailPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const session = await requireSession();
  if (session.user.kind !== "platform_admin") {
    redirect("/dashboard");
  }

  const { id } = await params;
  const db = getDb();
  const [fc] = await db.select().from(fraudCase).where(eq(fraudCase.id, id)).limit(1);
  if (!fc) {
    notFound();
  }

  const evidences = await db
    .select()
    .from(caseEvidence)
    .where(eq(caseEvidence.caseId, fc.id));

  return (
    <div className="min-h-screen bg-paper text-ink">
      <AppHeader session={session} />
      <main id="main-content" className="mx-auto max-w-5xl space-y-6 px-4 py-8 sm:px-6">
        <PageHeader
          title="Case review"
          subtitle={`Target: ${fc.targetType}${fc.targetDomain ? ` (${fc.targetDomain})` : ""} · Status: ${fc.status}`}
          code={`CASE-${fc.id.slice(0, 8).toUpperCase()}`}
          actions={
            <Link href="/admin" className="text-[14px] font-medium text-stamp underline">
              Back to admin queues
            </Link>
          }
        />

        <CaseDetailsSection fc={fc} />
        <EvidenceSection evidences={evidences} />
        <CaseAssistantSection caseId={fc.id} />

        {fc.status === "appealed" ? (
          <AppealReviewSection fc={fc} />
        ) : fc.status !== "decided" && fc.status !== "closed" ? (
          <section className="rounded-[8px] border border-rule bg-sheet p-6">
            <h2 className="mb-4 text-[20px] font-semibold text-ink">Decide case</h2>
            <AdminCaseDecisionForm caseId={fc.id} />
          </section>
        ) : null}
      </main>
    </div>
  );
}
