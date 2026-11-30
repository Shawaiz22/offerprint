import { desc, eq } from "drizzle-orm";
import { redirect } from "next/navigation";
import { AppHeader } from "@/components/AppHeader";
import { OrgChangeRequestForm, OrgFreeFieldsForm } from "@/components/org/OrgSettingsForms";
import { can } from "@/lib/permissions";
import { cancelOrgChangeAction } from "@/server/actions/org/settings";
import { requireSession } from "@/server/auth/guards";
import { getDb } from "@/server/db";
import { organization, orgChangeRequest } from "@/server/db/schema";

export const instant = false;

export default async function OrgSettingsPage() {
  const session = await requireSession();
  if (!session.organization || !session.membership) {
    redirect("/dashboard");
  }

  const canManageOrg = can(session.membership, "manage_org", session.sanctions);
  const db = getDb();

  const [orgRow] = await db
    .select()
    .from(organization)
    .where(eq(organization.id, session.organization.id))
    .limit(1);

  if (!orgRow) {
    redirect("/dashboard");
  }

  const changeRequests = await db
    .select()
    .from(orgChangeRequest)
    .where(eq(orgChangeRequest.orgId, orgRow.id))
    .orderBy(desc(orgChangeRequest.createdAt));

  return (
    <div className="min-h-screen bg-paper text-ink">
      <AppHeader session={session} />
      <main id="main-content" className="mx-auto max-w-4xl space-y-6 px-4 py-8 sm:px-6">
        <h1 className="text-[25px] font-semibold text-ink">Organization settings</h1>

        <section aria-labelledby="locked-fields-heading" className="rounded-[8px] border border-rule bg-sheet p-6">
          <h2 id="locked-fields-heading" className="text-[20px] font-semibold text-ink">
            Verified identity fields (locked)
          </h2>
          <dl className="mt-4 grid grid-cols-1 gap-4 text-[14px] sm:grid-cols-3">
            <div>
              <dt className="text-muted-ink">Legal name</dt>
              <dd className="mt-1 font-medium text-ink">{orgRow.legalName ?? orgRow.displayName}</dd>
            </div>
            <div>
              <dt className="text-muted-ink">Registration ID</dt>
              <dd className="mt-1 font-mono font-medium text-ink">
                {orgRow.registrationId ?? "—"}
              </dd>
            </div>
            <div>
              <dt className="text-muted-ink">Primary domain</dt>
              <dd className="mt-1 font-mono font-medium text-ink">{orgRow.primaryDomain}</dd>
            </div>
          </dl>

          {changeRequests.length > 0 ? (
            <div className="mt-6 border-t border-rule pt-4">
              <h3 className="text-[14px] font-semibold text-ink">Change requests</h3>
              <ul className="mt-2 space-y-2 text-[14px]">
                {changeRequests.map((cr) => (
                  <li
                    key={cr.id}
                    className="flex flex-wrap items-center justify-between gap-2 rounded-[4px] border border-rule bg-paper px-3 py-2"
                  >
                    <span>
                      <strong>{cr.field}</strong>: {cr.oldValue || "—"} → {cr.newValue} (
                      {cr.status})
                    </span>
                    {canManageOrg && (cr.status === "pending" || cr.status === "needs_info") ? (
                      <form
                        action={async (fd) => {
                          "use server";
                          await cancelOrgChangeAction(fd);
                        }}
                      >
                        <input type="hidden" name="requestId" value={cr.id} />
                        <button type="submit" className="text-[12.8px] text-rejected underline">
                          Cancel
                        </button>
                      </form>
                    ) : null}
                  </li>
                ))}
              </ul>
            </div>
          ) : null}

          {canManageOrg ? (
            <div className="mt-6 border-t border-rule pt-4">
              <h3 className="mb-3 text-[16px] font-semibold text-ink">Request a change</h3>
              <OrgChangeRequestForm />
            </div>
          ) : null}
        </section>

        {canManageOrg ? (
          <section aria-labelledby="free-fields-heading" className="rounded-[8px] border border-rule bg-sheet p-6">
            <h2 id="free-fields-heading" className="mb-4 text-[20px] font-semibold text-ink">
              General settings
            </h2>
            <OrgFreeFieldsForm
              displayName={orgRow.displayName}
              address={orgRow.address ?? ""}
              phone={orgRow.phone ?? ""}
              description={orgRow.description ?? ""}
              undoWindowMinutes={orgRow.undoWindowMinutes}
            />
          </section>
        ) : null}
      </main>
    </div>
  );
}
