/**
 * Creates or updates the platform_admin user from PLATFORM_ADMIN_EMAIL and PLATFORM_ADMIN_PASSWORD.
 * Run: npx tsx --conditions=react-server --env-file=.env.local scripts/seed-admin.ts
 */
import { eq } from "drizzle-orm";
import { hashPhone } from "@/lib/crypto/phone-hash";
import { getEnv } from "@/lib/env";
import { appendAuditEntry } from "@/server/audit/append-audit-entry";
import { getAuth } from "@/server/auth/better-auth";
import { closeDb, getDb } from "@/server/db";
import { user, userEmail } from "@/server/db/schema";

async function main() {
  const env = getEnv();
  const email = process.env.PLATFORM_ADMIN_EMAIL?.trim().toLowerCase();
  const password = process.env.PLATFORM_ADMIN_PASSWORD;

  if (!email || !email.includes("@")) {
    throw new Error("PLATFORM_ADMIN_EMAIL must be a valid email address");
  }
  if (!password || password.length < 8) {
    throw new Error("PLATFORM_ADMIN_PASSWORD must be at least 8 characters");
  }

  const db = getDb();
  const [existing] = await db.select().from(user).where(eq(user.email, email)).limit(1);

  if (existing) {
    await db
      .update(user)
      .set({ kind: "platform_admin", emailVerified: true })
      .where(eq(user.id, existing.id));
    console.log(`Platform admin already exists (${email}); ensured kind=platform_admin.`);
    await closeDb();
    return;
  }

  const auth = getAuth();
  const phone = "+910000000000";
  const phoneHash = hashPhone(phone, env.PHONE_HASH_PEPPER);

  const created = await auth.api.signUpEmail({
    body: {
      name: "Platform Admin",
      email,
      password,
      kind: "platform_admin",
      phone,
      phoneHash,
      isDemo: false,
    },
  });

  if (!created?.user?.id) {
    throw new Error("Failed to create platform admin user");
  }

  await db
    .update(user)
    .set({ kind: "platform_admin", emailVerified: true })
    .where(eq(user.id, created.user.id));

  await db
    .insert(userEmail)
    .values({
      userId: created.user.id,
      email,
      kind: "work",
      verifiedAt: new Date(),
    })
    .onConflictDoNothing();

  await appendAuditEntry({
    actorUserId: created.user.id,
    actorRole: "system",
    action: "admin.seeded",
    entityType: "user",
    entityId: created.user.id,
    payload: { kind: "platform_admin" },
  });

  console.log(`Platform admin created: ${email}`);
  await closeDb();
}

main().catch(async (error) => {
  console.error(error);
  await closeDb();
  process.exit(1);
});
