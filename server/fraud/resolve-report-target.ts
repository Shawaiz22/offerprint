import "server-only";
import { eq } from "drizzle-orm";
import type { SessionContext } from "@/server/auth/guards";
import { getDb } from "@/server/db";
import { organization, user } from "@/server/db/schema";

export type ReportTargetType = "candidate" | "staff" | "organization" | "domain";

export type ResolvedReportTarget =
  | {
      ok: true;
      targetUserId: string | null;
      targetOrgId: string | null;
      targetDomain: string | null;
      selfReported: boolean;
    }
  | { ok: false; error: { code: string; message: string } };

/** Turns the identifier typed into a fraud report into a user, organization or domain; flags reports an org admin files about its own staff. */
export async function resolveReportTarget(params: {
  targetType: ReportTargetType;
  identifier: string;
  reporter: SessionContext;
}): Promise<ResolvedReportTarget> {
  const db = getDb();
  const ident = params.identifier.toLowerCase();
  const none = { targetUserId: null, targetOrgId: null, targetDomain: null, selfReported: false };

  if (params.targetType === "candidate" || params.targetType === "staff") {
    const [u] = await db.select({ id: user.id }).from(user).where(eq(user.email, ident)).limit(1);
    if (!u) {
      return { ok: false, error: { code: "NOT_FOUND", message: "No user found with that email." } };
    }
    const { organization: org, membership } = params.reporter;
    const orgAdminReportingStaff =
      params.targetType === "staff" &&
      org !== null &&
      (membership?.role === "owner" || membership?.role === "admin");
    return {
      ok: true,
      ...none,
      targetUserId: u.id,
      selfReported: orgAdminReportingStaff,
      targetOrgId: orgAdminReportingStaff ? org.id : null,
    };
  }

  if (params.targetType === "organization") {
    const [o] = await db
      .select({ id: organization.id, primaryDomain: organization.primaryDomain })
      .from(organization)
      .where(eq(organization.primaryDomain, ident))
      .limit(1);
    if (!o) {
      return { ok: false, error: { code: "NOT_FOUND", message: "No organization found for that domain." } };
    }
    return { ok: true, ...none, targetOrgId: o.id, targetDomain: o.primaryDomain };
  }

  return { ok: true, ...none, targetDomain: ident };
}
