import { eq } from "drizzle-orm";
import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { Suspense } from "react";
import { AdminCaseDecisionForm } from "@/components/admin/AdminCaseDecisionForm";
import { AppHeader } from "@/components/AppHeader";
import { PageHeader } from "@/components/PageHeader";
import { PrintLoader } from "@/components/PrintLoader";
import {
  decideAppealAction,
  freezeCaseTargetAction,
} from "@/server/actions/fraud";
import { runCaseAssistant } from "@/server/ai/case-assistant";
import { requireSession } from "@/server/auth/guards";
import { getDb } from "@/server/db";
import { caseEvidence, fraudCase } from "@/server/db/schema";

export const instant = false;

async function CaseAssistantSection({ caseId }: { caseId: string }) {
  const assistant = await runCaseAssistant(caseId);

  if (!assistant.ok) {
    return <p className="text-[14px] text-muted-ink">{assistant.message}</p>;
  }

  return (
    <div className="animate-enter space-y-3 text-[14px]">
      <p className="text-ink">{assistant.data.summary}</p>
      <ul className="space-y-2">
        {assistant.data.keyFacts.map((fact, idx) => (
          <li key={idx} className="rounded-[4px] border border-rule bg-paper p-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="text-ink">{fact.statement}</span>
              <span
                className={`rounded-[4px] border px-2 py-0.5 text-[12px] font-medium ${
                  fact.verified
                    ? "border-verified text-verified"
                    : "border-pending text-pending"
                }`}
              >
                {fact.verified ? "Checked against records" : "Not confirmed"}
              </span>
            </div>
            <p className="mt-1 font-mono text-[11px] text-muted-ink">
              IDs: {fact.citedIds.join(", ") || "none"}
            </p>
          </li>
        ))}
      </ul>
    </div>
  );
}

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

        <section className="rounded-[8px] border border-rule bg-sheet p-6 space-y-3 text-[14px]">
          <h2 className="text-[20px] font-semibold text-ink">Case details</h2>
          <p>{fc.description}</p>
          {fc.targetResponse ? (
            <div className="rounded-[4px] border border-rule bg-paper p-3">
              <p className="font-medium text-ink">Target response</p>
              <p className="mt-1 text-muted-ink">{fc.targetResponse}</p>
            </div>
          ) : null}
          {fc.status === "reported" ? (
            <form
              action={async (fd) => {
                "use server";
                await freezeCaseTargetAction(fd);
              }}
            >
              <input type="hidden" name="caseId" value={fc.id} />
              <button
                type="submit"
                className="inline-flex min-h-11 items-center rounded-[4px] border border-pending px-4 py-2 text-[14px] font-medium text-pending hover:bg-paper"
              >
                Freeze target &amp; open 7-day response window
              </button>
            </form>
          ) : null}
        </section>

        <section className="rounded-[8px] border border-rule bg-sheet p-6 space-y-3">
          <h2 className="text-[20px] font-semibold text-ink">Evidence ({evidences.length})</h2>
          {evidences.length === 0 ? (
            <p className="text-[14px] text-muted-ink">No evidence attached yet.</p>
          ) : (
            <ul className="divide-y divide-rule text-[14px]">
              {evidences.map((ev) => (
                <li key={ev.id} className="flex flex-wrap justify-between gap-2 py-2.5">
                  <span>
                    <strong className="uppercase text-[12px]">{ev.strength}</strong> — {ev.note}
                  </span>
                  {ev.documentId ? (
                    <a
                      href={`/api/documents/${ev.documentId}`}
                      target="_blank"
                      rel="noreferrer"
                      className="text-stamp underline"
                    >
                      View document
                    </a>
                  ) : null}
                </li>
              ))}
            </ul>
          )}
        </section>

        <section className="rounded-[8px] border border-rule bg-sheet p-6 space-y-3">
          <h2 className="text-[20px] font-semibold text-ink">Case assistant summary</h2>
          <Suspense fallback={<PrintLoader size="sm" step="Summarizing case evidence" />}>
            <CaseAssistantSection caseId={fc.id} />
          </Suspense>
        </section>

        {fc.status === "appealed" ? (
          <section className="rounded-[8px] border border-rule bg-sheet p-6 space-y-3 text-[14px]">
            <h2 className="text-[20px] font-semibold text-ink">Appeal review</h2>
            <p>{fc.appealText}</p>
            <form
              action={async (fd) => {
                "use server";
                await decideAppealAction(fd);
              }}
              className="flex gap-3"
            >
              <input type="hidden" name="caseId" value={fc.id} />
              <button
                type="submit"
                name="appealDecision"
                value="upheld"
                className="inline-flex min-h-11 items-center rounded-[4px] border border-rejected px-4 py-2 font-medium text-rejected"
              >
                Uphold decision
              </button>
              <button
                type="submit"
                name="appealDecision"
                value="reinstated"
                className="inline-flex min-h-11 items-center rounded-[4px] bg-verified px-4 py-2 font-medium text-white"
              >
                Reinstate target
              </button>
            </form>
          </section>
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
