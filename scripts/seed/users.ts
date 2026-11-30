import { eq } from "drizzle-orm";
import { hashPhone } from "@/lib/crypto/phone-hash";
import { getEnv } from "@/lib/env";
import { getAuth } from "@/server/auth/better-auth";
import { getDb } from "@/server/db";
import { user, userEmail } from "@/server/db/schema";

type UserKind = "candidate" | "staff" | "platform_admin";

interface DemoUserInput {
  name: string;
  email: string;
  password: string;
  kind: UserKind;
  phone: string;
  designation?: string;
}

/** Creates a demo user through Better Auth, or returns the existing user's id. */
export async function ensureDemoUser(input: DemoUserInput): Promise<string> {
  const db = getDb();
  const [existing] = await db.select({ id: user.id }).from(user).where(eq(user.email, input.email)).limit(1);
  if (existing) {
    return existing.id;
  }

  const created = await getAuth().api.signUpEmail({
    body: {
      name: input.name,
      email: input.email,
      password: input.password,
      kind: input.kind,
      phone: input.phone,
      phoneHash: hashPhone(input.phone, getEnv().PHONE_HASH_PEPPER),
      designation: input.designation,
      isDemo: true,
    },
  });
  if (!created?.user?.id) {
    throw new Error(`Failed to create demo user ${input.email}`);
  }

  await db.update(user).set({ kind: input.kind, emailVerified: true, isDemo: true }).where(eq(user.id, created.user.id));
  await db
    .insert(userEmail)
    .values({
      userId: created.user.id,
      email: input.email,
      kind: input.kind === "candidate" ? "personal" : "work",
      verifiedAt: new Date(),
    })
    .onConflictDoNothing();
  return created.user.id;
}

const NAMED_USERS = [
  { key: "admin", name: "Platform admin (demo)", email: "admin@offerprint.example", kind: "platform_admin", phone: "+919000000001" },
  { key: "kabir", name: "Kabir Sethi", email: "kabir.sethi@nimbusledger.example", kind: "staff", phone: "+919000000002", designation: "Head of People" },
  { key: "tara", name: "Tara Joshi", email: "tara.joshi@nimbusledger.example", kind: "staff", phone: "+919000000003", designation: "Talent Partner" },
  { key: "dev", name: "Dev Malhotra", email: "dev.malhotra@kestrelrobotics.example", kind: "staff", phone: "+919000000004", designation: "VP Engineering" },
  { key: "meera", name: "Meera Rao", email: "meera.rao@riverbendit.example", kind: "staff", phone: "+919000000005", designation: "Placement Coordinator" },
  { key: "bright", name: "Vikram Nair", email: "vikram.nair@brightpathstaffing.example", kind: "staff", phone: "+919000000006", designation: "Director" },
  { key: "riya", name: "Riya Verma", email: "riya.verma@inbox.example", kind: "candidate", phone: "+919000000007" },
  { key: "aman", name: "Aman Khanna", email: "aman.khanna@inbox.example", kind: "candidate", phone: "+919000000008" },
] as const;

export type DemoUserIds = Record<(typeof NAMED_USERS)[number]["key"], string>;

/** Creates the eight named demo users and links Riya and Aman to their college emails. */
export async function seedNamedUsers(password: string): Promise<DemoUserIds> {
  const entries: [string, string][] = [];
  for (const { key, ...rest } of NAMED_USERS) {
    entries.push([key, await ensureDemoUser({ ...rest, password })]);
  }
  const ids = Object.fromEntries(entries);
  const now = new Date();
  await getDb()
    .insert(userEmail)
    .values([
      { userId: ids.riya, email: "riya.verma@riverbendit.example", kind: "college", verifiedAt: now },
      { userId: ids.aman, email: "aman.khanna@riverbendit.example", kind: "college", verifiedAt: now },
    ])
    .onConflictDoNothing();
  return {
    admin: ids.admin,
    kabir: ids.kabir,
    tara: ids.tara,
    dev: ids.dev,
    meera: ids.meera,
    bright: ids.bright,
    riya: ids.riya,
    aman: ids.aman,
  };
}
