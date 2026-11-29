import { eq } from "drizzle-orm";
import { notFound } from "next/navigation";
import { AppHeader } from "@/components/AppHeader";
import { formatIstDate } from "@/lib/format";
import {
  companyCaseAnswerAction,
  fileAppealAction,
  respondToCaseAction,
} from "@/server/actions/fraud";
import { requireSession } from "@/server/auth/guards";
import { getDb } from "@/server/db";
import { fraudCase } from "@/server/db/schema";

export const instant = false;

export default async function CaseParticipantPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const session = await requireSession();
  const { id } = await params;

  const db = getDb();
  const [fc] = await db.select().from(fraudCase).where(eq(fraudCase.id, id)).limit(1);
  if (!fc) {
    notFound();
  }

  const isTarget = fc.targetUserId === session.user.id;
  const isReporter = fc.reportedByUserId === session.user.id;
  const isOrgAdmin =
    session.organization !== null &&
    fc.targetOrgId === session.organization.id &&
    (session.membership?.role === "owner" || session.membership?.role === "admin");
  const isAdmin = session.user.kind === "platform_admin";

  if (!isTarget && !isReporter && !isOrgAdmin && !isAdmin) {
    notFound();
  }

  return (
    <div className="min-h-screen bg-paper text-ink">
      <AppHeader session={session} />
      <main id="main-content" className="mx-auto max-w-3xl space-y-6 px-4 py-8 sm:px-6">
        <h1 className="text-[25px] font-semibold text-ink">Case {fc.id.slice(0, 8)}</h1>

        <section className="rounded-[8px] border border-rule bg-sheet p-6 space-y-2 text-[14px]">
          <p>
            Status: <strong className="text-ink">{fc.status}</strong> · Target:{" "}
            <strong>{fc.targetType}</strong>
          </p>
          <p className="text-muted-ink">{fc.description}</p>
          {fc.responseDueAt ? (
            <p className="text-pending">Response due by {formatIstDate(fc.responseDueAt)}</p>
          ) : null}
          {fc.decision ? (
            <p className="font-medium text-ink">
              Decision: {fc.decision} — {fc.decisionReason}
            </p>
          ) : null}
        </section>

        {isTarget && (fc.status === "awaiting_response" || fc.status === "reported") ? (
          <section className="rounded-[8px] border border-rule bg-sheet p-6">
            <h2 className="mb-3 text-[20px] font-semibold text-ink">Your response</h2>
            <form
              action={async (fd) => {
                "use server";
                await respondToCaseAction(fd);
              }}
              className="space-y-3"
            >
              <input type="hidden" name="caseId" value={fc.id} />
              <textarea
                name="targetResponse"
                rows={4}
                required
                maxLength={2000}
                defaultValue={fc.targetResponse ?? ""}
                placeholder="Explain what happened and reference any evidence..."
                className="block w-full rounded-[4px] border border-rule p-3 text-[14px]"
              />
              <button
                type="submit"
                className="inline-flex min-h-11 items-center rounded-[4px] bg-stamp px-4 py-2 text-[14px] font-medium text-white"
              >
                Submit response
              </button>
            </form>
          </section>
        ) : null}

        {isOrgAdmin && fc.targetType === "staff" && !fc.companyResponse ? (
          <section className="rounded-[8px] border border-rule bg-sheet p-6 space-y-3">
            <h2 className="text-[20px] font-semibold text-ink">Organization statement</h2>
            <p className="text-[14px] text-muted-ink">
              Did this staff member act alone or was the action authorized by the company?
            </p>
            <form
              action={async (fd) => {
                "use server";
                await companyCaseAnswerAction(fd);
              }}
              className="flex gap-3"
            >
              <input type="hidden" name="caseId" value={fc.id} />
              <button
                type="submit"
                name="companyResponse"
                value="acted_alone"
                className="inline-flex min-h-11 items-center rounded-[4px] border border-rule px-4 py-2 text-[14px] font-medium text-ink"
              >
                Acted alone
              </button>
              <button
                type="submit"
                name="companyResponse"
                value="authorized"
                className="inline-flex min-h-11 items-center rounded-[4px] border border-rejected px-4 py-2 text-[14px] font-medium text-rejected"
              >
                Authorized by the company
              </button>
            </form>
          </section>
        ) : null}

        {isTarget && fc.status === "decided" && fc.decision !== "dismissed" ? (
          <section className="rounded-[8px] border border-rule bg-sheet p-6">
            <h2 className="mb-3 text-[20px] font-semibold text-ink">File an appeal</h2>
            <form
              action={async (fd) => {
                "use server";
                await fileAppealAction(fd);
              }}
              className="space-y-3"
            >
              <input type="hidden" name="caseId" value={fc.id} />
              <textarea
                name="appealText"
                rows={3}
                required
                maxLength={2000}
                placeholder="Explain why this decision should be reconsidered (within 14 days)..."
                className="block w-full rounded-[4px] border border-rule p-3 text-[14px]"
              />
              <button
                type="submit"
                className="inline-flex min-h-11 items-center rounded-[4px] bg-stamp px-4 py-2 text-[14px] font-medium text-white"
              >
                Submit appeal
              </button>
            </form>
          </section>
        ) : null}
      </main>
    </div>
  );
}
