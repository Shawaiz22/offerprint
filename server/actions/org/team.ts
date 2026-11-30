"use server";

import { and, eq } from "drizzle-orm";
import { revalidatePath } from "next/cache";
import { extractRegistrableDomain } from "@/lib/domains/classify-email-domain";
import { filterGrantablePermissions } from "@/lib/org/filter-grantable-permissions";
import { getAllowedPermissionsForOrgType, getDefaultPermissionsForRole } from "@/lib/permissions";
import { appendAuditEntry } from "@/server/audit/append-audit-entry";
import type { ActionResult } from "@/server/auth/guards";
import { getDb } from "@/server/db";
import { membership, notification, user } from "@/server/db/schema";
import { requireOrgPermission, type OrgActionContext } from "@/server/org/require-org-permission";

function actorRoleOf({ ctx }: OrgActionContext, fallback: string): string {
  return ctx.membership?.role ?? fallback;
}

async function findMembership(orgId: string, membershipId: string, status: "pending" | "active") {
  const [target] = await getDb()
    .select()
    .from(membership)
    .where(
      and(
        eq(membership.id, membershipId),
        eq(membership.orgId, orgId),
        eq(membership.status, status),
      ),
    )
    .limit(1);
  return target;
}

async function rejectJoinRequest(
  access: OrgActionContext,
  target: NonNullable<Awaited<ReturnType<typeof findMembership>>>,
): Promise<void> {
  const { ctx, org } = access;
  const db = getDb();
  await db
    .update(membership)
    .set({ status: "rejected", approvedBy: ctx.user.id, endedAt: new Date() })
    .where(eq(membership.id, target.id));

  await db.insert(notification).values({
    userId: target.userId,
    type: "membership.rejected",
    title: `Join request to ${org.displayName} was declined`,
    body: "Contact your organization admin if you think this was a mistake.",
    href: "/staff/status",
  });

  await appendAuditEntry({
    actorUserId: ctx.user.id,
    actorRole: actorRoleOf(access, "admin"),
    action: "membership.rejected",
    entityType: "membership",
    entityId: target.id,
    payload: { orgId: org.id },
  });
}

/** Approves or rejects a staff join request with selected permissions. */
export async function decideJoinRequestAction(formData: FormData): Promise<ActionResult<null>> {
  const access = await requireOrgPermission("manage_team");
  if (!access.ok) {
    return access;
  }
  const { ctx, org } = access.data;

  const membershipId = String(formData.get("membershipId") ?? "");
  const decision = String(formData.get("decision") ?? "");
  if (!membershipId || (decision !== "approve" && decision !== "reject")) {
    return { ok: false, error: { code: "VALIDATION_ERROR", message: "Invalid request." } };
  }

  const target = await findMembership(org.id, membershipId, "pending");
  if (!target) {
    return { ok: false, error: { code: "NOT_FOUND", message: "Join request not found." } };
  }

  if (decision === "reject") {
    await rejectJoinRequest(access.data, target);
    revalidatePath("/org/team");
    return { ok: true, data: null };
  }

  const requestedPerms = filterGrantablePermissions(formData.getAll("permissions").map(String), {
    allowedForOrg: getAllowedPermissionsForOrgType(org.type),
    canGrantAdmins: false,
  });

  const db = getDb();
  await db
    .update(membership)
    .set({
      status: "active",
      role: "member",
      permissions: requestedPerms,
      approvedBy: ctx.user.id,
    })
    .where(eq(membership.id, target.id));

  await db.insert(notification).values({
    userId: target.userId,
    type: "membership.approved",
    title: `You now have access to ${org.displayName}`,
    body: "Log in to open your organization workspace.",
    href: "/dashboard",
  });

  await appendAuditEntry({
    actorUserId: ctx.user.id,
    actorRole: actorRoleOf(access.data, "admin"),
    action: "membership.approved",
    entityType: "membership",
    entityId: target.id,
    payload: { orgId: org.id, permissions: requestedPerms },
  });

  revalidatePath("/org/team");
  return { ok: true, data: null };
}

/** Updates an active member's permissions. */
export async function updateMemberPermissionsAction(
  formData: FormData,
): Promise<ActionResult<null>> {
  const access = await requireOrgPermission("manage_team");
  if (!access.ok) {
    return access;
  }
  const { ctx, org } = access.data;

  const target = await findMembership(org.id, String(formData.get("membershipId") ?? ""), "active");
  if (!target || target.role === "owner") {
    return {
      ok: false,
      error: { code: "FORBIDDEN", message: "Cannot edit owner permissions here." },
    };
  }

  const canGrantAdmins =
    ctx.membership?.role === "owner" || Boolean(ctx.membership?.permissions.includes("manage_admins"));
  const nextPerms = filterGrantablePermissions(formData.getAll("permissions").map(String), {
    allowedForOrg: getAllowedPermissionsForOrgType(org.type),
    canGrantAdmins,
  });

  await getDb()
    .update(membership)
    .set({ permissions: nextPerms })
    .where(eq(membership.id, target.id));

  await appendAuditEntry({
    actorUserId: ctx.user.id,
    actorRole: actorRoleOf(access.data, "admin"),
    action: "membership.permissions_updated",
    entityType: "membership",
    entityId: target.id,
    payload: { orgId: org.id, permissions: nextPerms },
  });

  revalidatePath("/org/team");
  return { ok: true, data: null };
}

/** Removes an active non-owner member from the organization. */
export async function removeMemberAction(formData: FormData): Promise<ActionResult<null>> {
  const access = await requireOrgPermission("manage_team");
  if (!access.ok) {
    return access;
  }
  const { ctx, org } = access.data;

  const target = await findMembership(org.id, String(formData.get("membershipId") ?? ""), "active");
  if (!target || target.role === "owner") {
    return {
      ok: false,
      error: { code: "FORBIDDEN", message: "Cannot remove the organization owner." },
    };
  }

  await getDb()
    .update(membership)
    .set({ status: "removed", endedAt: new Date() })
    .where(eq(membership.id, target.id));

  await appendAuditEntry({
    actorUserId: ctx.user.id,
    actorRole: actorRoleOf(access.data, "admin"),
    action: "membership.removed",
    entityType: "membership",
    entityId: target.id,
    payload: { orgId: org.id },
  });

  revalidatePath("/org/team");
  return { ok: true, data: null };
}

/** Promotes an existing verified-domain staff member to admin (requires manage_admins). */
export async function inviteAdminAction(
  _prev: ActionResult<{ message: string }> | null,
  formData: FormData,
): Promise<ActionResult<{ message: string }>> {
  const access = await requireOrgPermission("manage_admins");
  if (!access.ok) {
    return access;
  }
  const { ctx, org } = access.data;

  const email = String(formData.get("email") ?? "").trim().toLowerCase();
  if (!email || extractRegistrableDomain(email) !== org.primaryDomain) {
    return {
      ok: false,
      error: {
        code: "DOMAIN_MISMATCH",
        message: `Admin email must be on ${org.primaryDomain}.`,
        field: "email",
      },
    };
  }

  const db = getDb();
  const [invitee] = await db.select().from(user).where(eq(user.email, email)).limit(1);
  if (!invitee || invitee.kind !== "staff") {
    return {
      ok: false,
      error: {
        code: "USER_NOT_FOUND",
        message: "Ask your colleague to sign up as staff with their work email first.",
      },
    };
  }

  const adminPerms = [...getDefaultPermissionsForRole("admin", org.type)];
  const [existing] = await db
    .select()
    .from(membership)
    .where(and(eq(membership.orgId, org.id), eq(membership.userId, invitee.id)))
    .limit(1);

  if (existing?.role === "owner") {
    return {
      ok: false,
      error: { code: "ALREADY_OWNER", message: "This person is already the organization owner." },
    };
  }

  const grant = {
    role: "admin",
    permissions: adminPerms,
    status: "active",
    invitedBy: ctx.user.id,
    approvedBy: ctx.user.id,
  } as const;
  if (existing) {
    await db
      .update(membership)
      .set({ ...grant, endedAt: null })
      .where(eq(membership.id, existing.id));
  } else {
    await db.insert(membership).values({ ...grant, orgId: org.id, userId: invitee.id });
  }

  await db.insert(notification).values({
    userId: invitee.id,
    type: "org.admin_granted",
    title: `You were made an admin of ${org.displayName}`,
    body: "You now have admin permissions for your organization.",
    href: "/org/team",
  });

  await appendAuditEntry({
    actorUserId: ctx.user.id,
    actorRole: actorRoleOf(access.data, "owner"),
    action: "org.admin_invited",
    entityType: "user",
    entityId: invitee.id,
    payload: { orgId: org.id },
  });

  revalidatePath("/org/team");
  return { ok: true, data: { message: `${invitee.name} is now an admin.` } };
}
