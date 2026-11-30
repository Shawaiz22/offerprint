import { ALL_PERMISSIONS, type Permission } from "@/lib/permissions";

export interface GrantablePermissionRules {
  allowedForOrg: readonly Permission[];
  canGrantAdmins: boolean;
}

/** Keeps only known permissions that suit the org type; manage_admins needs an explicit right to grant it. */
export function filterGrantablePermissions(
  requested: readonly string[],
  rules: GrantablePermissionRules,
): Permission[] {
  return requested.filter(
    (p): p is Permission =>
      isPermission(p) &&
      rules.allowedForOrg.includes(p) &&
      (p !== "manage_admins" || rules.canGrantAdmins),
  );
}

function isPermission(value: string): value is Permission {
  return (ALL_PERMISSIONS as readonly string[]).includes(value);
}
