import "server-only";
import { requirePermission, type ActionResult, type SessionContext } from "@/server/auth/guards";
import type { Permission } from "@/lib/permissions";

export interface OrgActionContext {
  ctx: SessionContext;
  org: NonNullable<SessionContext["organization"]>;
}

/** Checks a permission and returns the caller's organization, so org actions never trust a client org id. */
export async function requireOrgPermission(
  permission: Permission,
): Promise<ActionResult<OrgActionContext>> {
  const permRes = await requirePermission(permission);
  if (!permRes.ok) {
    return permRes;
  }
  const org = permRes.data.organization;
  if (!org) {
    return { ok: false, error: { code: "NO_ORG", message: "No organization." } };
  }
  return { ok: true, data: { ctx: permRes.data, org } };
}
