import { eq } from "drizzle-orm";
import { notFound } from "next/navigation";
import { AppHeader } from "@/components/AppHeader";
import {
  AppealSection,
  CaseSummary,
  OrgStatementSection,
  TargetResponseSection,
} from "@/components/fraud/CaseParticipantSections";
import { requireSession } from "@/server/auth/guards";
import type { SessionContext } from "@/server/auth/guards";
import { getDb } from "@/server/db";
import { fraudCase } from "@/server/db/schema";

export const instant = false;

type FraudCaseRow = typeof fraudCase.$inferSelect;

function participantRoles(session: SessionContext, fc: FraudCaseRow) {
  const isOrgAdmin =
    session.organization !== null &&
    fc.targetOrgId === session.organization.id &&
    (session.membership?.role === "owner" || session.membership?.role === "admin");
  return {
    isTarget: fc.targetUserId === session.user.id,
    isReporter: fc.reportedByUserId === session.user.id,
    isOrgAdmin,
    isAdmin: session.user.kind === "platform_admin",
  };
}

export default async function CaseParticipantPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const session = await requireSession();
  const { id } = await params;

  const [fc] = await getDb().select().from(fraudCase).where(eq(fraudCase.id, id)).limit(1);
  if (!fc) {
    notFound();
  }
  const roles = participantRoles(session, fc);
  if (!Object.values(roles).some(Boolean)) {
    notFound();
  }

  const canRespond = roles.isTarget && (fc.status === "awaiting_response" || fc.status === "reported");
  const canAnswerForOrg = roles.isOrgAdmin && fc.targetType === "staff" && !fc.companyResponse;
  const canAppeal = roles.isTarget && fc.status === "decided" && fc.decision !== "dismissed";

  return (
    <div className="min-h-screen bg-paper text-ink">
      <AppHeader session={session} />
      <main id="main-content" className="mx-auto max-w-3xl space-y-6 px-4 py-8 sm:px-6">
        <h1 className="text-[25px] font-semibold text-ink">Case {fc.id.slice(0, 8)}</h1>
        <CaseSummary fc={fc} />
        {canRespond ? <TargetResponseSection caseId={fc.id} existing={fc.targetResponse} /> : null}
        {canAnswerForOrg ? <OrgStatementSection caseId={fc.id} /> : null}
        {canAppeal ? <AppealSection caseId={fc.id} /> : null}
      </main>
    </div>
  );
}
