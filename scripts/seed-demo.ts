/**
 * Idempotent demo data seeder for Offerprint (all fictional, .example domains, is_demo = true).
 * Run: npx tsx --conditions=react-server --env-file=.env.local scripts/seed-demo.ts [--reset]
 */
import { mkdir, writeFile } from "node:fs/promises";
import path from "node:path";
import { eq } from "drizzle-orm";
import { appendAuditEntry } from "@/server/audit/append-audit-entry";
import { closeDb, getDb } from "@/server/db";
import { organization, user } from "@/server/db/schema";
import { generateOfferLetterPdf } from "@/server/offers/generate-letter-pdf";
import { seedFraudCases, seedPendingTamarindSubmissions } from "./seed/cases";
import { generateDemoPdfHiddenInstructions, generateDemoPdfScam } from "./seed/letters";
import { seedIssuedOffers } from "./seed/offers";
import { seedMemberships, seedOrganizations } from "./seed/organizations";
import { seedNamedUsers } from "./seed/users";

async function resetDemoData() {
  const db = getDb();
  console.log("Resetting demo data...");
  await db.delete(organization).where(eq(organization.isDemo, true));
  await db.delete(user).where(eq(user.isDemo, true));
}

async function isAlreadySeeded(): Promise<boolean> {
  const [existing] = await getDb()
    .select({ id: organization.id })
    .from(organization)
    .where(eq(organization.primaryDomain, "nimbusledger.example"))
    .limit(1);
  return Boolean(existing);
}

async function writeDemoLetters(riyaNimbus: { code: string; verifyToken: string }) {
  const demoDir = path.join(process.cwd(), "public", "demo-letters");
  await mkdir(demoDir, { recursive: true });

  const genuinePdf = await generateOfferLetterPdf({
    code: riyaNimbus.code,
    verifyToken: riyaNimbus.verifyToken,
    issuerName: "Nimbus Ledger Pvt Ltd",
    issuerDomain: "nimbusledger.example",
    candidateName: "Riya Verma",
    candidateEmail: "riya.verma@inbox.example",
    role: "Software Engineer",
    location: "Pune",
    annualCtc: 950000,
    annualFixed: 850000,
    annualVariable: 100000,
    offerDate: "2026-11-15",
    joiningDate: "2027-06-01",
    expiresOn: "2026-12-30",
  });
  await writeFile(path.join(demoDir, "nimbus-ledger-riya-genuine.pdf"), genuinePdf);
  await writeFile(path.join(demoDir, "nimbus-ledger-careers-scam.pdf"), await generateDemoPdfScam());
  await writeFile(path.join(demoDir, "tamarind-hidden-instructions.pdf"), await generateDemoPdfHiddenInstructions());
}

async function main() {
  if (process.argv.includes("--reset")) {
    await resetDemoData();
  } else if (await isAlreadySeeded()) {
    console.log("Demo data already seeded. Use --reset to reseed.");
    await closeDb();
    return;
  }

  const password = process.env.DEMO_PASSWORD || "Offerprint@Demo2026";
  const now = new Date();
  const ids = await seedNamedUsers(password);
  const orgs = await seedOrganizations(now);
  const memberships = await seedMemberships(orgs, ids);
  const { riyaNimbus, riyaKestrel } = await seedIssuedOffers({ orgs, memberships, ids, password, now });
  await seedPendingTamarindSubmissions({ riyaId: ids.riya, tamarindId: orgs.tamarind.id });
  await seedFraudCases({ adminId: ids.admin, amanId: ids.aman, riyaKestrel, now });

  await appendAuditEntry({
    actorUserId: ids.admin,
    actorRole: "system",
    action: "demo.seeded",
    entityType: "organization",
    entityId: orgs.nimbus.id,
    payload: { demo: true },
  });

  await writeDemoLetters(riyaNimbus);
  console.log("Demo data seeded and 3 demo letters written to public/demo-letters/.");
  await closeDb();
}

main().catch(async (error) => {
  console.error(error);
  await closeDb();
  process.exit(1);
});
