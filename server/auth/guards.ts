import "server-only";
import { and, eq, or } from "drizzle-orm";
import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { connection } from "next/server";
import {
  can,
  type MembershipForAuth,
  type MembershipRole,
  type MembershipStatus,
  type OrgStatus,
  type OrgType,
  type Permission,
  type SanctionForAuth,
  type SanctionLevel,
} from "@/lib/permissions";
import { getAuth } from "@/server/auth/better-auth";
import { getDb } from "@/server/db";
import { membership, organization, sanction, user } from "@/server/db/schema";

export type ActionResult<T> =
  | { ok: true; data: T }
  | { ok: false; error: { code: string; message: string; field?: string } };

export interface SessionContext {
  user: {
    id: string;
    name: string;
    email: string;
    kind: "candidate" | "staff" | "platform_admin";
    phone: string;
    phoneHash: string;
    designation: string | null;
    isDemo: boolean;
    deletionScheduledAt: Date | null;
  };
  membership: (MembershipForAuth & { id: string; orgId: string }) | null;
  organization: {
    id: string;
    type: OrgType;
    displayName: string;
    primaryDomain: string;
    status: OrgStatus;
    undoWindowMinutes: number;
    isDemo: boolean;
  } | null;
  sanctions: SanctionForAuth[];
}

type AppDbHandle = ReturnType<typeof getDb>;

async function loadUserRow(db: AppDbHandle, userId: string) {
  const [dbUser] = await db
    .select({
      id: user.id,
      name: user.name,
      email: user.email,
      kind: user.kind,
      phone: user.phone,
      phoneHash: user.phoneHash,
      designation: user.designation,
      isDemo: user.isDemo,
      deletionScheduledAt: user.deletionScheduledAt,
      deletedAt: user.deletedAt,
    })
    .from(user)
    .where(eq(user.id, userId))
    .limit(1);
  return dbUser;
}

async function loadActiveMembershipRow(db: AppDbHandle, userId: string) {
  const [activeMembership] = await db
    .select({
      id: membership.id,
      orgId: membership.orgId,
      role: membership.role,
      status: membership.status,
      permissions: membership.permissions,
      orgType: organization.type,
      orgStatus: organization.status,
      orgDisplayName: organization.displayName,
      orgPrimaryDomain: organization.primaryDomain,
      orgUndoWindowMinutes: organization.undoWindowMinutes,
      orgIsDemo: organization.isDemo,
    })
    .from(membership)
    .innerJoin(organization, eq(membership.orgId, organization.id))
    .where(and(eq(membership.userId, userId), eq(membership.status, "active")))
    .limit(1);
  return activeMembership;
}

async function loadSanctions(
  db: AppDbHandle,
  target: { userId: string; phoneHash: string; orgId?: string },
): Promise<SanctionForAuth[]> {
  const conditions = [eq(sanction.userId, target.userId)];
  if (target.phoneHash) {
    conditions.push(eq(sanction.phoneHash, target.phoneHash));
  }
  if (target.orgId) {
    conditions.push(eq(sanction.orgId, target.orgId));
  }

  const rows = await db
    .select({
      level: sanction.level,
      startsAt: sanction.startsAt,
      endsAt: sanction.endsAt,
      liftedAt: sanction.liftedAt,
    })
    .from(sanction)
    .where(or(...conditions));

  return rows.map((row) => ({
    level: row.level as SanctionLevel,
    startsAt: row.startsAt,
    endsAt: row.endsAt,
    liftedAt: row.liftedAt,
  }));
}

type ActiveMembershipRow = NonNullable<Awaited<ReturnType<typeof loadActiveMembershipRow>>>;

function toMembership(row: ActiveMembershipRow): NonNullable<SessionContext["membership"]> {
  return {
    id: row.id,
    orgId: row.orgId,
    role: row.role as MembershipRole,
    status: row.status as MembershipStatus,
    permissions: row.permissions,
    orgType: row.orgType as OrgType,
    orgStatus: row.orgStatus as OrgStatus,
  };
}

function toOrganization(row: ActiveMembershipRow): NonNullable<SessionContext["organization"]> {
  return {
    id: row.orgId,
    type: row.orgType as OrgType,
    displayName: row.orgDisplayName,
    primaryDomain: row.orgPrimaryDomain,
    status: row.orgStatus as OrgStatus,
    undoWindowMinutes: row.orgUndoWindowMinutes,
    isDemo: row.orgIsDemo,
  };
}

/** Loads the current authenticated user, active membership, org, and applicable sanctions. */
export async function getSessionContext(): Promise<SessionContext | null> {
  await connection();
  const auth = getAuth();
  const session = await auth.api.getSession({
    headers: await headers(),
  });

  if (!session?.user?.id) {
    return null;
  }

  const db = getDb();
  const dbUser = await loadUserRow(db, session.user.id);
  if (!dbUser || dbUser.deletedAt !== null) {
    return null;
  }

  const activeMembership = await loadActiveMembershipRow(db, dbUser.id);
  const sanctions = await loadSanctions(db, {
    userId: dbUser.id,
    phoneHash: dbUser.phoneHash,
    orgId: activeMembership?.orgId,
  });

  return {
    user: {
      id: dbUser.id,
      name: dbUser.name,
      email: dbUser.email,
      kind: dbUser.kind,
      phone: dbUser.phone,
      phoneHash: dbUser.phoneHash,
      designation: dbUser.designation,
      isDemo: dbUser.isDemo,
      deletionScheduledAt: dbUser.deletionScheduledAt,
    },
    membership: activeMembership ? toMembership(activeMembership) : null,
    organization: activeMembership ? toOrganization(activeMembership) : null,
    sanctions,
  };
}

/** Requires an authenticated session for Server Components, redirecting to /login if missing. */
export async function requireSession(): Promise<SessionContext> {
  const ctx = await getSessionContext();
  if (!ctx) {
    redirect("/login");
  }
  return ctx;
}

/** Checks a permission in Server Actions, returning a typed error result if denied. */
export async function requirePermission(
  permission: Permission,
  orgId?: string,
): Promise<ActionResult<SessionContext>> {
  const ctx = await getSessionContext();
  if (!ctx) {
    return {
      ok: false,
      error: { code: "UNAUTHENTICATED", message: "Log in to continue." },
    };
  }
  if (orgId && ctx.organization?.id !== orgId) {
    return {
      ok: false,
      error: { code: "FORBIDDEN", message: "You do not have access to this organization." },
    };
  }
  if (!can(ctx.membership, permission, ctx.sanctions)) {
    return {
      ok: false,
      error: { code: "FORBIDDEN", message: "You do not have permission for this action." },
    };
  }
  return { ok: true, data: ctx };
}

/** Requires a platform_admin session for Server Actions or pages. */
export async function requirePlatformAdmin(): Promise<ActionResult<SessionContext>> {
  const ctx = await getSessionContext();
  if (!ctx) {
    return {
      ok: false,
      error: { code: "UNAUTHENTICATED", message: "Log in to continue." },
    };
  }
  if (ctx.user.kind !== "platform_admin") {
    return {
      ok: false,
      error: { code: "FORBIDDEN", message: "Platform admin access is required." },
    };
  }
  return { ok: true, data: ctx };
}
