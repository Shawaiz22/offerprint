import { redirect } from "next/navigation";
import { AppHeader } from "@/components/AppHeader";
import {
  CampusAggregatesSection,
  LinkedStudentsSection,
  WithdrawnAlerts,
} from "@/components/coordinator/PlacementSections";
import { PageHeader } from "@/components/PageHeader";
import { can } from "@/lib/permissions";
import { requireSession } from "@/server/auth/guards";
import { buildRoleAggregates, loadPlacementData } from "./placement-data";

export const instant = false;

export default async function CoordinatorWorkspacePage() {
  const session = await requireSession();
  if (
    !session.organization ||
    session.organization.type !== "institution" ||
    !can(session.membership, "view_placements", session.sanctions)
  ) {
    redirect("/dashboard");
  }

  const inst = session.organization;
  const { linkedStudents, studentOffers } = await loadPlacementData(inst.primaryDomain);
  const withdrawn = studentOffers.filter((o) => o.offerStatus === "Withdrawn");

  return (
    <div className="min-h-screen bg-paper text-ink">
      <AppHeader session={session} />
      <main id="main-content" className="mx-auto max-w-5xl space-y-6 px-4 py-8 sm:px-6">
        <PageHeader
          title="Placement cell register"
          subtitle={`${inst.displayName} — Student offer statuses and companies only (individual salaries are never shown).`}
          meta={inst.primaryDomain}
        />
        {withdrawn.length > 0 ? <WithdrawnAlerts offers={withdrawn} /> : null}
        <LinkedStudentsSection students={linkedStudents} offers={studentOffers} domain={inst.primaryDomain} />
        <CampusAggregatesSection aggregates={buildRoleAggregates(studentOffers)} />
      </main>
    </div>
  );
}
