export const ALL_PERMISSIONS = [
  "issue_offers",
  "verify_offers",
  "check_candidates",
  "manage_team",
  "manage_org",
  "manage_admins",
  "view_placements",
] as const;

export type Permission = (typeof ALL_PERMISSIONS)[number];

export const TRUST_PERMISSIONS: readonly Permission[] = [
  "issue_offers",
  "verify_offers",
  "check_candidates",
];

export type OrgType = "company" | "agency" | "institution";
export type OrgStatus = "pending" | "needs_info" | "verified" | "rejected" | "suspended";
export type MembershipRole = "owner" | "admin" | "member";
export type MembershipStatus = "pending" | "active" | "rejected" | "removed";
export type SanctionLevel = "freeze" | "warning" | "suspension" | "blacklist";

export interface MembershipForAuth {
  role: MembershipRole;
  status: MembershipStatus;
  permissions: readonly string[];
  orgType: OrgType;
  orgStatus: OrgStatus;
}

export interface SanctionForAuth {
  level: SanctionLevel;
  startsAt: Date;
  endsAt: Date | null;
  liftedAt: Date | null;
}

const COMPANY_PERMISSIONS: readonly Permission[] = [
  "issue_offers",
  "verify_offers",
  "check_candidates",
  "manage_team",
  "manage_org",
  "manage_admins",
];

const INSTITUTION_PERMISSIONS: readonly Permission[] = [
  "manage_team",
  "manage_org",
  "manage_admins",
  "view_placements",
];

/** Returns all valid permissions for an organization type. */
export function getAllowedPermissionsForOrgType(orgType: OrgType): readonly Permission[] {
  return orgType === "institution" ? INSTITUTION_PERMISSIONS : COMPANY_PERMISSIONS;
}

/** Returns default permissions granted when a role is assigned on an organization. */
export function getDefaultPermissionsForRole(
  role: MembershipRole,
  orgType: OrgType,
): readonly Permission[] {
  const allowed = getAllowedPermissionsForOrgType(orgType);
  if (role === "owner") {
    return [...allowed];
  }
  if (role === "admin") {
    return allowed.filter((p) => p !== "manage_admins");
  }
  return orgType === "institution" ? ["view_placements"] : [];
}

/** Returns true if a sanction is currently restricting trust actions. */
export function isSanctionRestrictive(
  sanction: SanctionForAuth,
  now: Date = new Date(),
): boolean {
  if (sanction.level === "warning") {
    return false;
  }
  if (sanction.liftedAt !== null) {
    return false;
  }
  if (sanction.startsAt > now) {
    return false;
  }
  if (sanction.endsAt !== null && sanction.endsAt <= now) {
    return false;
  }
  return true;
}

/** Checks whether an organization member may perform a given permission. */
export function can(
  membership: MembershipForAuth | null | undefined,
  permission: Permission,
  sanctions: readonly SanctionForAuth[] = [],
  now: Date = new Date(),
): boolean {
  if (!membership) {
    return false;
  }
  if (membership.status !== "active") {
    return false;
  }
  if (membership.orgStatus !== "verified") {
    return false;
  }

  const allowedForOrg = getAllowedPermissionsForOrgType(membership.orgType);
  if (!allowedForOrg.includes(permission)) {
    return false;
  }

  if (TRUST_PERMISSIONS.includes(permission)) {
    const restricted = sanctions.some((s) => isSanctionRestrictive(s, now));
    if (restricted) {
      return false;
    }
  }

  if (membership.role === "owner") {
    return true;
  }

  return membership.permissions.includes(permission);
}
