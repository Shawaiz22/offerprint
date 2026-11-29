"use server";

import { randomBytes } from "node:crypto";
import { and, eq, inArray, ne } from "drizzle-orm";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { z } from "zod";
import { CLAIM_EXPIRY_DAYS, UNDO_WINDOW_MAX, UNDO_WINDOW_MIN } from "@/lib/constants";
import { extractRegistrableDomain } from "@/lib/domains/classify-email-domain";
import {
  ALL_PERMISSIONS,
  getAllowedPermissionsForOrgType,
  getDefaultPermissionsForRole,
  type OrgType,
  type Permission,
} from "@/lib/permissions";
import { appendAuditEntry } from "@/server/audit/append-audit-entry";
import {
  getSessionContext,
  requirePermission,
  requirePlatformAdmin,
  type ActionResult,
} from "@/server/auth/guards";
import { getDb } from "@/server/db";
import {
  membership,
  notification,
  organization,
  orgChangeRequest,
  orgClaim,
  orgDomain,
  user,
  verificationRequest,
} from "@/server/db/schema";
import { storeEncryptedDocument } from "@/server/documents/store";
import { checkOfferprintDnsTxt } from "@/server/domains/check-mx";
import { sendEmail } from "@/server/email/mailer";

const claimProofSchema = z
  .object({
    claimId: z.string().uuid(),
    mode: z.enum(["dns", "letter"]),
    legalName: z.string().trim().min(2, "Enter the legal name.").max(200),
    registrationKind: z.enum(["cin", "llpin", "gstin"]),
    registrationId: z.string().trim().min(5, "Enter the registration ID.").max(40),
    address: z.string().trim().min(5, "Enter the registered address.").max(400),
    website: z.string().trim().url("Enter a valid website URL (https://...).").max(200),
  })
  .strict();

const decideClaimSchema = z
  .object({
    claimId: z.string().uuid(),
    decision: z.enum(["approved", "rejected", "needs_info"]),
    reason: z.string().trim().max(500).optional(),
  })
  .strict();

const freeFieldsSchema = z
  .object({
    displayName: z.string().trim().min(2).max(200),
    address: z.string().trim().max(400),
    phone: z.string().trim().max(30),
    description: z.string().trim().max(1000),
    undoWindowMinutes: z.coerce
      .number()
      .int()
      .min(UNDO_WINDOW_MIN)
      .max(UNDO_WINDOW_MAX),
  })
  .strict();

const changeRequestSchema = z
  .object({
    field: z.enum(["legal_name", "registration_id", "primary_domain", "extra_domain"]),
    newValue: z.string().trim().min(2).max(200),
    reason: z.string().trim().min(5, "Explain why this change is needed.").max(500),
  })
  .strict();

/** Submits DNS TXT or authorization letter proof for an organization claim. */
export async function submitClaimProofAction(
  _prev: ActionResult<{ message: string; dnsVerified?: boolean }> | null,
  formData: FormData,
): Promise<ActionResult<{ message: string; dnsVerified?: boolean }>> {
  const ctx = await getSessionContext();
  if (!ctx) {
    return { ok: false, error: { code: "UNAUTHENTICATED", message: "Log in to continue." } };
  }

  const parsed = claimProofSchema.safeParse({
    claimId: formData.get("claimId"),
    mode: formData.get("mode"),
    legalName: formData.get("legalName"),
    registrationKind: formData.get("registrationKind"),
    registrationId: formData.get("registrationId"),
    address: formData.get("address"),
    website: formData.get("website"),
  });

  if (!parsed.success) {
    const first = parsed.error.issues[0];
    return {
      ok: false,
      error: {
        code: "VALIDATION_ERROR",
        message: first?.message ?? "Check all claim fields.",
        field: first?.path[0] ? String(first.path[0]) : undefined,
      },
    };
  }

  const db = getDb();
  const [claim] = await db
    .select()
    .from(orgClaim)
    .where(and(eq(orgClaim.id, parsed.data.claimId), eq(orgClaim.claimantUserId, ctx.user.id)))
    .limit(1);

  if (!claim) {
    return { ok: false, error: { code: "NOT_FOUND", message: "Claim not found." } };
  }
  if (claim.status === "approved" || claim.status === "rejected" || claim.status === "expired") {
    return {
      ok: false,
      error: { code: "CLAIM_CLOSED", message: "This claim is already closed." },
    };
  }

  const websiteDomain = extractRegistrableDomain(parsed.data.website);
  if (websiteDomain !== claim.domain) {
    return {
      ok: false,
      error: {
        code: "WEBSITE_DOMAIN_MISMATCH",
        message: `Website must be on ${claim.domain}.`,
        field: "website",
      },
    };
  }

  let authDocId = claim.authorizationDocumentId;
  let dnsOk = false;

  if (parsed.data.mode === "dns") {
    dnsOk = await checkOfferprintDnsTxt(claim.domain, claim.dnsToken);
    if (!dnsOk) {
      return {
        ok: false,
        error: {
          code: "DNS_NOT_FOUND",
          message: `TXT record offerprint-verify=${claim.dnsToken} was not found at _offerprint.${claim.domain}.`,
        },
      };
    }
  } else {
    const file = formData.get("authorizationFile");
    if (!(file instanceof File) || file.size === 0) {
      return {
        ok: false,
        error: {
          code: "MISSING_FILE",
          message: "Upload a signed authorization letter (PDF, PNG, or JPEG).",
          field: "authorizationFile",
        },
      };
    }
    const stored = await storeEncryptedDocument({
      file,
      kind: "authorization",
      ownerUserId: ctx.user.id,
      orgId: claim.orgId,
    });
    if (!stored.ok) {
      return {
        ok: false,
        error: { code: "INVALID_FILE", message: stored.message, field: "authorizationFile" },
      };
    }
    authDocId = stored.documentId;
  }

  await db
    .update(organization)
    .set({
      legalName: parsed.data.legalName,
      registrationKind: parsed.data.registrationKind,
      registrationId: parsed.data.registrationId,
      address: parsed.data.address,
      website: parsed.data.website,
      dnsVerifiedAt: dnsOk ? new Date() : undefined,
    })
    .where(eq(organization.id, claim.orgId));

  await db
    .update(orgClaim)
    .set({
      authorizationDocumentId: authDocId,
      status: "submitted",
    })
    .where(eq(orgClaim.id, claim.id));

  await appendAuditEntry({
    actorUserId: ctx.user.id,
    actorRole: "staff",
    action: "org.claim_submitted",
    entityType: "org_claim",
    entityId: claim.id,
    payload: { orgId: claim.orgId, mode: parsed.data.mode, dnsOk },
  });

  revalidatePath(`/org/claim/${claim.id}`);
  return {
    ok: true,
    data: {
      message: dnsOk
        ? "DNS TXT verified and claim submitted for admin review."
        : "Authorization letter uploaded and claim submitted for admin review.",
      dnsVerified: dnsOk,
    },
  };
}

/** Starts a takeover claim for an organization that currently has no active admin. */
export async function startTakeoverClaimAction(): Promise<ActionResult<{ claimId: string }>> {
  const ctx = await getSessionContext();
  if (!ctx || ctx.user.kind !== "staff") {
    return { ok: false, error: { code: "FORBIDDEN", message: "Only staff accounts can file a takeover." } };
  }

  const domain = extractRegistrableDomain(ctx.user.email);
  if (!domain) {
    return { ok: false, error: { code: "INVALID_DOMAIN", message: "Invalid email domain." } };
  }

  const db = getDb();
  const [org] = await db
    .select()
    .from(organization)
    .where(and(eq(organization.primaryDomain, domain), eq(organization.status, "verified")))
    .limit(1);

  if (!org) {
    return {
      ok: false,
      error: { code: "NOT_FOUND", message: "No verified organization found for your domain." },
    };
  }

  const activeAdmins = await db
    .select({ id: membership.id, permissions: membership.permissions, role: membership.role })
    .from(membership)
    .where(and(eq(membership.orgId, org.id), eq(membership.status, "active")));

  const hasActiveAdmin = activeAdmins.some(
    (m) => m.role === "owner" || m.permissions.includes("manage_team"),
  );
  if (hasActiveAdmin) {
    return {
      ok: false,
      error: {
        code: "ADMIN_EXISTS",
        message: "This organization already has an active admin. Ask them to approve your access.",
      },
    };
  }

  const [claim] = await db
    .insert(orgClaim)
    .values({
      kind: "takeover",
      domain,
      orgId: org.id,
      claimantUserId: ctx.user.id,
      status: "pending",
      dnsToken: randomBytes(16).toString("hex"),
      expiresAt: new Date(Date.now() + CLAIM_EXPIRY_DAYS * 24 * 60 * 60_000),
    })
    .returning({ id: orgClaim.id });

  await appendAuditEntry({
    actorUserId: ctx.user.id,
    actorRole: "staff",
    action: "org.takeover_started",
    entityType: "org_claim",
    entityId: claim.id,
    payload: { orgId: org.id },
  });

  redirect(`/org/claim/${claim.id}`);
}

/** Approves, rejects, or requests more info on an organization claim (platform_admin only). */
export async function decideClaimAction(
  _prev: ActionResult<{ message: string }> | null,
  formData: FormData,
): Promise<ActionResult<{ message: string }>> {
  const adminRes = await requirePlatformAdmin();
  if (!adminRes.ok) {
    return adminRes;
  }
  const admin = adminRes.data;

  const parsed = decideClaimSchema.safeParse({
    claimId: formData.get("claimId"),
    decision: formData.get("decision"),
    reason: formData.get("reason") || undefined,
  });
  if (!parsed.success) {
    return {
      ok: false,
      error: { code: "VALIDATION_ERROR", message: "Invalid claim decision." },
    };
  }

  if (
    (parsed.data.decision === "rejected" || parsed.data.decision === "needs_info") &&
    !parsed.data.reason
  ) {
    return {
      ok: false,
      error: {
        code: "REASON_REQUIRED",
        message: "Enter a reason when rejecting or asking for more info.",
        field: "reason",
      },
    };
  }

  const db = getDb();
  const [claim] = await db
    .select()
    .from(orgClaim)
    .where(eq(orgClaim.id, parsed.data.claimId))
    .limit(1);

  if (!claim) {
    return { ok: false, error: { code: "NOT_FOUND", message: "Claim not found." } };
  }
  if (claim.status === "approved" || claim.status === "rejected" || claim.status === "expired") {
    return { ok: false, error: { code: "ALREADY_DECIDED", message: "Claim is already closed." } };
  }

  const [org] = await db
    .select()
    .from(organization)
    .where(eq(organization.id, claim.orgId))
    .limit(1);

  if (!org) {
    return { ok: false, error: { code: "NOT_FOUND", message: "Organization not found." } };
  }

  const now = new Date();

  if (parsed.data.decision === "approved") {
    await db.transaction(async (tx) => {
      if (claim.kind === "new_org") {
        await tx
          .update(organization)
          .set({ status: "verified", verifiedAt: now })
          .where(eq(organization.id, org.id));

        await tx
          .insert(orgDomain)
          .values({
            orgId: org.id,
            domain: claim.domain,
            verifiedVia: org.dnsVerifiedAt ? "dns_txt" : "admin_review",
            verifiedAt: now,
          })
          .onConflictDoNothing();

        await tx
          .update(verificationRequest)
          .set({ orgId: org.id })
          .where(eq(verificationRequest.domain, claim.domain));
      } else {
        await tx
          .update(membership)
          .set({ status: "removed", endedAt: now })
          .where(
            and(
              eq(membership.orgId, org.id),
              eq(membership.role, "owner"),
              eq(membership.status, "active"),
            ),
          );
      }

      const ownerPermissions = [...getDefaultPermissionsForRole("owner", org.type as OrgType)];
      const [existingMembership] = await tx
        .select({ id: membership.id })
        .from(membership)
        .where(and(eq(membership.orgId, org.id), eq(membership.userId, claim.claimantUserId)))
        .limit(1);

      if (existingMembership) {
        await tx
          .update(membership)
          .set({
            role: "owner",
            permissions: ownerPermissions,
            status: "active",
            approvedBy: admin.user.id,
            endedAt: null,
          })
          .where(eq(membership.id, existingMembership.id));
      } else {
        await tx.insert(membership).values({
          orgId: org.id,
          userId: claim.claimantUserId,
          role: "owner",
          permissions: ownerPermissions,
          status: "active",
          approvedBy: admin.user.id,
        });
      }

      await tx
        .update(orgClaim)
        .set({
          status: "approved",
          reviewerId: admin.user.id,
          decisionReason: parsed.data.reason ?? null,
          decidedAt: now,
        })
        .where(eq(orgClaim.id, claim.id));

      await tx
        .update(orgClaim)
        .set({
          status: "rejected",
          reviewerId: admin.user.id,
          decisionReason: "Another claim for this domain was approved first.",
          decidedAt: now,
        })
        .where(
          and(
            eq(orgClaim.domain, claim.domain),
            ne(orgClaim.id, claim.id),
            inArray(orgClaim.status, ["pending", "submitted", "needs_info"]),
          ),
        );

      await tx.insert(notification).values({
        userId: claim.claimantUserId,
        type: "org.verified",
        title: `${org.displayName} is now verified`,
        body: "Your organization claim was approved. You can now manage your team and offers.",
        href: "/dashboard",
      });

      await appendAuditEntry(
        {
          actorUserId: admin.user.id,
          actorRole: "platform_admin",
          action: "org.claim_approved",
          entityType: "org_claim",
          entityId: claim.id,
          payload: { orgId: org.id, kind: claim.kind },
        },
        tx,
      );
    });

    const [claimant] = await db
      .select({ email: user.email })
      .from(user)
      .where(eq(user.id, claim.claimantUserId))
      .limit(1);
    if (claimant?.email && !claimant.email.endsWith(".example")) {
      await sendEmail({
        to: claimant.email,
        subject: `${org.displayName} is verified on Offerprint`,
        text: `Your claim for ${org.displayName} (${claim.domain}) has been approved. Log in to Offerprint to get started.`,
      }).catch(() => undefined);
    }

    revalidatePath("/admin");
    return { ok: true, data: { message: "Claim approved." } };
  }

  await db
    .update(orgClaim)
    .set({
      status: parsed.data.decision,
      reviewerId: admin.user.id,
      decisionReason: parsed.data.reason ?? null,
      decidedAt: parsed.data.decision === "rejected" ? now : null,
    })
    .where(eq(orgClaim.id, claim.id));

  if (claim.kind === "new_org") {
    await db
      .update(organization)
      .set({ status: parsed.data.decision === "rejected" ? "rejected" : "needs_info" })
      .where(eq(organization.id, org.id));
  }

  await db.insert(notification).values({
    userId: claim.claimantUserId,
    type: `org.claim_${parsed.data.decision}`,
    title:
      parsed.data.decision === "needs_info"
        ? `More information needed for ${org.displayName}`
        : `Claim rejected for ${org.displayName}`,
    body: parsed.data.reason ?? "Log in to view the reviewer note.",
    href: `/org/claim/${claim.id}`,
  });

  await appendAuditEntry({
    actorUserId: admin.user.id,
    actorRole: "platform_admin",
    action: `org.claim_${parsed.data.decision}`,
    entityType: "org_claim",
    entityId: claim.id,
    payload: { orgId: org.id },
  });

  revalidatePath("/admin");
  return {
    ok: true,
    data: {
      message:
        parsed.data.decision === "needs_info"
          ? "Requested more information."
          : "Claim rejected.",
    },
  };
}

/** Approves or rejects a staff join request with selected permissions. */
export async function decideJoinRequestAction(formData: FormData): Promise<ActionResult<null>> {
  const permRes = await requirePermission("manage_team");
  if (!permRes.ok) {
    return permRes;
  }
  const ctx = permRes.data;
  const org = ctx.organization;
  if (!org) {
    return { ok: false, error: { code: "NO_ORG", message: "No organization." } };
  }

  const membershipId = String(formData.get("membershipId") ?? "");
  const decision = String(formData.get("decision") ?? "");
  if (!membershipId || (decision !== "approve" && decision !== "reject")) {
    return { ok: false, error: { code: "VALIDATION_ERROR", message: "Invalid request." } };
  }

  const db = getDb();
  const [target] = await db
    .select()
    .from(membership)
    .where(
      and(
        eq(membership.id, membershipId),
        eq(membership.orgId, org.id),
        eq(membership.status, "pending"),
      ),
    )
    .limit(1);

  if (!target) {
    return { ok: false, error: { code: "NOT_FOUND", message: "Join request not found." } };
  }

  if (decision === "reject") {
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
      actorRole: ctx.membership?.role ?? "admin",
      action: "membership.rejected",
      entityType: "membership",
      entityId: target.id,
      payload: { orgId: org.id },
    });

    revalidatePath("/org/team");
    return { ok: true, data: null };
  }

  const allowedForOrg = getAllowedPermissionsForOrgType(org.type);
  const requestedPerms = formData
    .getAll("permissions")
    .map(String)
    .filter(
      (p): p is Permission =>
        ALL_PERMISSIONS.includes(p as Permission) &&
        allowedForOrg.includes(p as Permission) &&
        p !== "manage_admins",
    );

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
    actorRole: ctx.membership?.role ?? "admin",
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
  const permRes = await requirePermission("manage_team");
  if (!permRes.ok) {
    return permRes;
  }
  const ctx = permRes.data;
  const org = ctx.organization;
  if (!org) {
    return { ok: false, error: { code: "NO_ORG", message: "No organization." } };
  }

  const membershipId = String(formData.get("membershipId") ?? "");
  const db = getDb();
  const [target] = await db
    .select()
    .from(membership)
    .where(
      and(
        eq(membership.id, membershipId),
        eq(membership.orgId, org.id),
        eq(membership.status, "active"),
      ),
    )
    .limit(1);

  if (!target || target.role === "owner") {
    return {
      ok: false,
      error: { code: "FORBIDDEN", message: "Cannot edit owner permissions here." },
    };
  }

  const allowedForOrg = getAllowedPermissionsForOrgType(org.type);
  const canGrantAdmins = ctx.membership?.role === "owner" || ctx.membership?.permissions.includes("manage_admins");
  const nextPerms = formData
    .getAll("permissions")
    .map(String)
    .filter(
      (p): p is Permission =>
        ALL_PERMISSIONS.includes(p as Permission) &&
        allowedForOrg.includes(p as Permission) &&
        (p !== "manage_admins" || Boolean(canGrantAdmins)),
    );

  await db
    .update(membership)
    .set({ permissions: nextPerms })
    .where(eq(membership.id, target.id));

  await appendAuditEntry({
    actorUserId: ctx.user.id,
    actorRole: ctx.membership?.role ?? "admin",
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
  const permRes = await requirePermission("manage_team");
  if (!permRes.ok) {
    return permRes;
  }
  const ctx = permRes.data;
  const org = ctx.organization;
  if (!org) {
    return { ok: false, error: { code: "NO_ORG", message: "No organization." } };
  }

  const membershipId = String(formData.get("membershipId") ?? "");
  const db = getDb();
  const [target] = await db
    .select()
    .from(membership)
    .where(
      and(
        eq(membership.id, membershipId),
        eq(membership.orgId, org.id),
        eq(membership.status, "active"),
      ),
    )
    .limit(1);

  if (!target || target.role === "owner") {
    return {
      ok: false,
      error: { code: "FORBIDDEN", message: "Cannot remove the organization owner." },
    };
  }

  await db
    .update(membership)
    .set({ status: "removed", endedAt: new Date() })
    .where(eq(membership.id, target.id));

  await appendAuditEntry({
    actorUserId: ctx.user.id,
    actorRole: ctx.membership?.role ?? "admin",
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
  const permRes = await requirePermission("manage_admins");
  if (!permRes.ok) {
    return permRes;
  }
  const ctx = permRes.data;
  const org = ctx.organization;
  if (!org) {
    return { ok: false, error: { code: "NO_ORG", message: "No organization." } };
  }

  const email = String(formData.get("email") ?? "").trim().toLowerCase();
  const domain = extractRegistrableDomain(email);
  if (!email || domain !== org.primaryDomain) {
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

  if (existing) {
    await db
      .update(membership)
      .set({
        role: "admin",
        permissions: adminPerms,
        status: "active",
        invitedBy: ctx.user.id,
        approvedBy: ctx.user.id,
        endedAt: null,
      })
      .where(eq(membership.id, existing.id));
  } else {
    await db.insert(membership).values({
      orgId: org.id,
      userId: invitee.id,
      role: "admin",
      permissions: adminPerms,
      status: "active",
      invitedBy: ctx.user.id,
      approvedBy: ctx.user.id,
    });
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
    actorRole: ctx.membership?.role ?? "owner",
    action: "org.admin_invited",
    entityType: "user",
    entityId: invitee.id,
    payload: { orgId: org.id },
  });

  revalidatePath("/org/team");
  return { ok: true, data: { message: `${invitee.name} is now an admin.` } };
}

/** Updates free organization settings (display name, address, phone, description, undo window). */
export async function updateOrgFreeFieldsAction(
  _prev: ActionResult<{ message: string }> | null,
  formData: FormData,
): Promise<ActionResult<{ message: string }>> {
  const permRes = await requirePermission("manage_org");
  if (!permRes.ok) {
    return permRes;
  }
  const ctx = permRes.data;
  const org = ctx.organization;
  if (!org) {
    return { ok: false, error: { code: "NO_ORG", message: "No organization." } };
  }

  const parsed = freeFieldsSchema.safeParse({
    displayName: formData.get("displayName"),
    address: formData.get("address") ?? "",
    phone: formData.get("phone") ?? "",
    description: formData.get("description") ?? "",
    undoWindowMinutes: formData.get("undoWindowMinutes"),
  });

  if (!parsed.success) {
    return {
      ok: false,
      error: {
        code: "VALIDATION_ERROR",
        message: parsed.error.issues[0]?.message ?? "Check organization settings.",
      },
    };
  }

  const db = getDb();
  await db
    .update(organization)
    .set({
      displayName: parsed.data.displayName,
      address: parsed.data.address || null,
      phone: parsed.data.phone || null,
      description: parsed.data.description || null,
      undoWindowMinutes: parsed.data.undoWindowMinutes,
    })
    .where(eq(organization.id, org.id));

  await appendAuditEntry({
    actorUserId: ctx.user.id,
    actorRole: ctx.membership?.role ?? "admin",
    action: "org.settings_updated",
    entityType: "organization",
    entityId: org.id,
    payload: { undoWindowMinutes: parsed.data.undoWindowMinutes },
  });

  revalidatePath("/org/settings");
  return { ok: true, data: { message: "Organization settings saved." } };
}

/** Submits a change request for a locked organization field with required reason and proof document. */
export async function requestOrgChangeAction(
  _prev: ActionResult<{ message: string }> | null,
  formData: FormData,
): Promise<ActionResult<{ message: string }>> {
  const permRes = await requirePermission("manage_org");
  if (!permRes.ok) {
    return permRes;
  }
  const ctx = permRes.data;
  const org = ctx.organization;
  if (!org) {
    return { ok: false, error: { code: "NO_ORG", message: "No organization." } };
  }

  const parsed = changeRequestSchema.safeParse({
    field: formData.get("field"),
    newValue: formData.get("newValue"),
    reason: formData.get("reason"),
  });

  if (!parsed.success) {
    return {
      ok: false,
      error: {
        code: "VALIDATION_ERROR",
        message: parsed.error.issues[0]?.message ?? "Check change request fields.",
      },
    };
  }

  const file = formData.get("proofFile");
  if (!(file instanceof File) || file.size === 0) {
    return {
      ok: false,
      error: { code: "MISSING_PROOF", message: "Upload a proof document (PDF, PNG, or JPEG)." },
    };
  }

  const stored = await storeEncryptedDocument({
    file,
    kind: "change_proof",
    ownerUserId: ctx.user.id,
    orgId: org.id,
  });
  if (!stored.ok) {
    return { ok: false, error: { code: "INVALID_FILE", message: stored.message } };
  }

  const db = getDb();
  const [orgRow] = await db
    .select()
    .from(organization)
    .where(eq(organization.id, org.id))
    .limit(1);

  const oldValue =
    parsed.data.field === "legal_name"
      ? (orgRow?.legalName ?? "")
      : parsed.data.field === "registration_id"
        ? (orgRow?.registrationId ?? "")
        : parsed.data.field === "primary_domain"
          ? (orgRow?.primaryDomain ?? "")
          : "";

  const [created] = await db
    .insert(orgChangeRequest)
    .values({
      orgId: org.id,
      field: parsed.data.field,
      oldValue,
      newValue: parsed.data.newValue,
      reason: parsed.data.reason,
      proofDocumentId: stored.documentId,
      status: "pending",
      requestedBy: ctx.user.id,
    })
    .returning({ id: orgChangeRequest.id });

  await appendAuditEntry({
    actorUserId: ctx.user.id,
    actorRole: ctx.membership?.role ?? "admin",
    action: "org.change_requested",
    entityType: "org_change_request",
    entityId: created.id,
    payload: { orgId: org.id, field: parsed.data.field },
  });

  revalidatePath("/org/settings");
  return {
    ok: true,
    data: { message: "Change request submitted. Existing values stay active until approved." },
  };
}

/** Cancels a pending organization change request. */
export async function cancelOrgChangeAction(formData: FormData): Promise<ActionResult<null>> {
  const permRes = await requirePermission("manage_org");
  if (!permRes.ok) {
    return permRes;
  }
  const ctx = permRes.data;
  const org = ctx.organization;
  if (!org) {
    return { ok: false, error: { code: "NO_ORG", message: "No organization." } };
  }

  const requestId = String(formData.get("requestId") ?? "");
  const db = getDb();
  await db
    .update(orgChangeRequest)
    .set({ status: "cancelled" })
    .where(
      and(
        eq(orgChangeRequest.id, requestId),
        eq(orgChangeRequest.orgId, org.id),
        inArray(orgChangeRequest.status, ["pending", "needs_info"]),
      ),
    );

  revalidatePath("/org/settings");
  return { ok: true, data: null };
}

/** Approves or rejects a locked-field organization change request (platform_admin only). */
export async function decideOrgChangeAction(formData: FormData): Promise<ActionResult<null>> {
  const adminRes = await requirePlatformAdmin();
  if (!adminRes.ok) {
    return adminRes;
  }
  const admin = adminRes.data;

  const requestId = String(formData.get("requestId") ?? "");
  const decision = String(formData.get("decision") ?? "");
  const reason = String(formData.get("reason") ?? "").trim();

  if (!requestId || (decision !== "approved" && decision !== "rejected")) {
    return { ok: false, error: { code: "VALIDATION_ERROR", message: "Invalid decision." } };
  }

  const db = getDb();
  const [req] = await db
    .select()
    .from(orgChangeRequest)
    .where(eq(orgChangeRequest.id, requestId))
    .limit(1);

  if (!req || (req.status !== "pending" && req.status !== "needs_info")) {
    return { ok: false, error: { code: "NOT_FOUND", message: "Pending change request not found." } };
  }

  const now = new Date();
  await db.transaction(async (tx) => {
    await tx
      .update(orgChangeRequest)
      .set({
        status: decision,
        reviewerId: admin.user.id,
        decisionReason: reason || null,
        decidedAt: now,
      })
      .where(eq(orgChangeRequest.id, req.id));

    if (decision === "approved") {
      if (req.field === "legal_name") {
        await tx
          .update(organization)
          .set({ legalName: req.newValue })
          .where(eq(organization.id, req.orgId));
      } else if (req.field === "registration_id") {
        await tx
          .update(organization)
          .set({ registrationId: req.newValue })
          .where(eq(organization.id, req.orgId));
      } else if (req.field === "primary_domain") {
        await tx
          .update(organization)
          .set({ primaryDomain: req.newValue.toLowerCase() })
          .where(eq(organization.id, req.orgId));
      } else if (req.field === "extra_domain") {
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

    await tx.insert(notification).values({
      userId: req.requestedBy,
      type: `org.change_${decision}`,
      title: `Organization change request ${decision}`,
      body: reason || `${req.field} change was ${decision}.`,
      href: "/org/settings",
    });

    await appendAuditEntry(
      {
        actorUserId: admin.user.id,
        actorRole: "platform_admin",
        action: "org.field_changed",
        entityType: "org_change_request",
        entityId: req.id,
        payload: { orgId: req.orgId, field: req.field, decision },
      },
      tx,
    );
  });

  revalidatePath("/admin");
  return { ok: true, data: null };
}
