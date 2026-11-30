import "server-only";
import { eq } from "drizzle-orm";
import type { AppDb } from "@/server/db";
import { organization, orgDomain, type orgChangeRequest } from "@/server/db/schema";

type Tx = Parameters<Parameters<AppDb["transaction"]>[0]>[0];
type ChangeRequestRow = typeof orgChangeRequest.$inferSelect;
type OrgRow = typeof organization.$inferSelect;
type ChangeField = ChangeRequestRow["field"];

/** Returns the organization's current value for a locked field, so the request records what it replaces. */
export function currentValueForField(field: ChangeField, org: OrgRow | undefined): string {
  switch (field) {
    case "legal_name":
      return org?.legalName ?? "";
    case "registration_id":
      return org?.registrationId ?? "";
    case "primary_domain":
      return org?.primaryDomain ?? "";
    default:
      return "";
  }
}

/** Writes an approved locked-field change onto the organization (or adds the extra domain). */
export async function applyApprovedChange(tx: Tx, req: ChangeRequestRow, now: Date): Promise<void> {
  const target = eq(organization.id, req.orgId);
  if (req.field === "legal_name") {
    await tx.update(organization).set({ legalName: req.newValue }).where(target);
  } else if (req.field === "registration_id") {
    await tx.update(organization).set({ registrationId: req.newValue }).where(target);
  } else if (req.field === "primary_domain") {
    await tx
      .update(organization)
      .set({ primaryDomain: req.newValue.toLowerCase() })
      .where(target);
  } else {
    await tx
      .insert(orgDomain)
      .values({
        orgId: req.orgId,
        domain: req.newValue.toLowerCase(),
        verifiedVia: "admin_review",
        verifiedAt: now,
      })
      .onConflictDoNothing();
  }
}
