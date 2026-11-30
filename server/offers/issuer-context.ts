import "server-only";
import { requirePermission, type ActionResult, type SessionContext } from "@/server/auth/guards";

/** The caller, active org and membership of someone allowed to issue offers. */
export interface IssuerContext {
  userId: string;
  org: NonNullable<SessionContext["organization"]>;
  mem: NonNullable<SessionContext["membership"]>;
}

/** Requires the issue_offers permission and an active org, for every action that issues or changes offers. */
export async function requireIssuer(): Promise<ActionResult<IssuerContext>> {
  const permRes = await requirePermission("issue_offers");
  if (!permRes.ok) {
    return permRes;
  }
  const { organization, membership, user } = permRes.data;
  if (!organization || !membership) {
    return { ok: false, error: { code: "NO_ORG", message: "No active organization." } };
  }
  return { ok: true, data: { userId: user.id, org: organization, mem: membership } };
}
