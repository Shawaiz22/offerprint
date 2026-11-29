import { desc, eq } from "drizzle-orm";
import { redirect } from "next/navigation";
import { requireSession } from "@/server/auth/guards";
import { getDb } from "@/server/db";
import { orgClaim } from "@/server/db/schema";

export const instant = false;

export default async function DashboardRouterPage() {
  const session = await requireSession();

  if (session.user.kind === "platform_admin") {
    redirect("/admin");
  }

  if (session.user.kind === "candidate") {
    redirect("/candidate");
  }

  if (session.organization && session.membership?.status === "active") {
    if (session.organization.type === "institution") {
      redirect("/coordinator");
    }
    redirect("/hr");
  }

  const db = getDb();
  const [latestClaim] = await db
    .select({ id: orgClaim.id, status: orgClaim.status })
    .from(orgClaim)
    .where(eq(orgClaim.claimantUserId, session.user.id))
    .orderBy(desc(orgClaim.createdAt))
    .limit(1);

  if (latestClaim && (latestClaim.status === "pending" || latestClaim.status === "needs_info")) {
    redirect(`/org/claim/${latestClaim.id}`);
  }

  redirect("/staff/status");
}
