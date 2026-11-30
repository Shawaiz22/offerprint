import { getDefaultPermissionsForRole } from "@/lib/permissions";
import { getDb } from "@/server/db";
import { membership, organization, orgDomain } from "@/server/db/schema";
import type { DemoUserIds } from "./users";

type OrgValues = typeof organization.$inferInsert;

async function insertOrg(values: OrgValues) {
  const [row] = await getDb()
    .insert(organization)
    .values({ ...values, isDemo: true })
    .returning();
  return row;
}

/** Creates the five demo organizations and their verified domains. */
export async function seedOrganizations(now: Date) {
  const nimbus = await insertOrg({
    type: "company",
    displayName: "Nimbus Ledger Pvt Ltd",
    legalName: "Nimbus Ledger Private Limited",
    registrationKind: "cin",
    registrationId: "U72900PN2021PTC198765",
    website: "https://nimbusledger.example",
    primaryDomain: "nimbusledger.example",
    status: "verified",
    verifiedAt: now,
  });
  const kestrel = await insertOrg({
    type: "company",
    displayName: "Kestrel Robotics Pvt Ltd",
    legalName: "Kestrel Robotics Private Limited",
    registrationKind: "cin",
    registrationId: "U31909KA2020PTC145678",
    website: "https://kestrelrobotics.example",
    primaryDomain: "kestrelrobotics.example",
    status: "verified",
    verifiedAt: now,
    dnsVerifiedAt: now,
  });
  const tamarind = await insertOrg({
    type: "company",
    displayName: "Tamarind Analytics LLP",
    legalName: "Tamarind Analytics LLP",
    registrationKind: "llpin",
    registrationId: "AAZ-4321",
    website: "https://tamarindanalytics.example",
    primaryDomain: "tamarindanalytics.example",
    status: "pending",
  });
  const brightpath = await insertOrg({
    type: "agency",
    displayName: "BrightPath Staffing",
    legalName: "BrightPath Staffing Services Pvt Ltd",
    registrationKind: "gstin",
    registrationId: "29AAACB1234F1Z5",
    website: "https://brightpathstaffing.example",
    primaryDomain: "brightpathstaffing.example",
    status: "verified",
    verifiedAt: now,
  });
  const riverbend = await insertOrg({
    type: "institution",
    displayName: "Riverbend Institute of Technology",
    legalName: "Riverbend Institute of Technology",
    registrationKind: "gstin",
    registrationId: "27AAATR9988K1Z1",
    website: "https://riverbendit.example",
    primaryDomain: "riverbendit.example",
    status: "verified",
    verifiedAt: now,
  });

  await getDb()
    .insert(orgDomain)
    .values([
      { orgId: nimbus.id, domain: "nimbusledger.example", verifiedVia: "admin_review", verifiedAt: now },
      { orgId: kestrel.id, domain: "kestrelrobotics.example", verifiedVia: "dns_txt", verifiedAt: now },
      { orgId: brightpath.id, domain: "brightpathstaffing.example", verifiedVia: "admin_review", verifiedAt: now },
      { orgId: riverbend.id, domain: "riverbendit.example", verifiedVia: "admin_review", verifiedAt: now },
    ])
    .onConflictDoNothing();

  return { nimbus, kestrel, tamarind, brightpath, riverbend };
}

type SeededOrgs = Awaited<ReturnType<typeof seedOrganizations>>;

async function insertMembership(values: typeof membership.$inferInsert) {
  const [row] = await getDb().insert(membership).values(values).returning();
  return row;
}

/** Makes each demo staff user an active member of their organization. */
export async function seedMemberships(orgs: SeededOrgs, ids: DemoUserIds) {
  const ownerOf = (orgId: string, userId: string, type: "company" | "agency" | "institution") =>
    insertMembership({
      orgId,
      userId,
      role: "owner",
      permissions: [...getDefaultPermissionsForRole("owner", type)],
      status: "active",
      approvedBy: ids.admin,
    });

  const kabirMem = await ownerOf(orgs.nimbus.id, ids.kabir, "company");
  await insertMembership({
    orgId: orgs.nimbus.id,
    userId: ids.tara,
    role: "member",
    permissions: ["issue_offers", "verify_offers", "check_candidates"],
    status: "active",
    approvedBy: ids.kabir,
  });
  const devMem = await ownerOf(orgs.kestrel.id, ids.dev, "company");
  await ownerOf(orgs.riverbend.id, ids.meera, "institution");
  const brightMem = await ownerOf(orgs.brightpath.id, ids.bright, "agency");
  return { kabirMem, devMem, brightMem };
}
