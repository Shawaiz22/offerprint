import "server-only";
import { and, eq, inArray } from "drizzle-orm";
import { getDb } from "@/server/db";
import { sendEmail } from "@/server/email/mailer";
import { membership, notification, organization, userEmail } from "@/server/db/schema";
import type { offer } from "@/server/db/schema";

type OfferRow = typeof offer.$inferSelect;

/** Notifies the candidate in app that the issuer withdrew the offer or marked it Joined. */
export async function notifyCandidateOfCompanyChange(params: {
  row: OfferRow;
  orgName: string;
  targetStatus: "Withdrawn" | "Joined";
  reason: string;
}): Promise<void> {
  const { row, orgName, targetStatus, reason } = params;
  if (!row.candidateUserId) {
    return;
  }
  const withdrawn = targetStatus === "Withdrawn";
  await getDb().insert(notification).values({
    userId: row.candidateUserId,
    type: `offer.${targetStatus.toLowerCase()}`,
    title: withdrawn
      ? `${orgName} withdrew offer ${row.code}`
      : `${orgName} marked offer ${row.code} as Joined`,
    body: withdrawn ? `Reason: ${reason}` : "Confirm or dispute this Joined status on your offer page.",
    href: `/offers/${row.id}`,
  });
}

/** Notifies coordinators of verified institutions linked to the candidate's college emails that an Accepted offer was withdrawn. */
async function notifyCoordinatorsOfWithdrawal(params: {
  candidateUserId: string;
  orgName: string;
  reason: string;
}): Promise<void> {
  const db = getDb();
  const candidateEmails = await db
    .select({ email: userEmail.email })
    .from(userEmail)
    .where(and(eq(userEmail.userId, params.candidateUserId), eq(userEmail.kind, "college")));

  const collegeDomains = candidateEmails
    .map((e) => e.email.split("@")[1]?.toLowerCase())
    .filter((d): d is string => Boolean(d));
  if (collegeDomains.length === 0) {
    return;
  }

  const instOrgs = await db
    .select({ id: organization.id })
    .from(organization)
    .where(
      and(
        eq(organization.type, "institution"),
        eq(organization.status, "verified"),
        inArray(organization.primaryDomain, collegeDomains),
      ),
    );

  for (const inst of instOrgs) {
    const coords = await db
      .select({ userId: membership.userId })
      .from(membership)
      .where(and(eq(membership.orgId, inst.id), eq(membership.status, "active")));
    for (const c of coords) {
      await db.insert(notification).values({
        userId: c.userId,
        type: "coordinator.offer_withdrawn",
        title: `Accepted offer withdrawn by ${params.orgName}`,
        body: `An offer that was previously Accepted was withdrawn (${params.reason}).`,
        href: "/coordinator",
      });
    }
  }
}

/** Emails the candidate about a withdrawal and tells linked coordinators when an Accepted offer was withdrawn. */
export async function notifyAfterWithdrawal(params: {
  row: OfferRow;
  orgName: string;
  reason: string;
}): Promise<void> {
  const { row, orgName, reason } = params;
  if (row.candidateEmail && !row.candidateEmail.endsWith(".example")) {
    await sendEmail({
      to: row.candidateEmail,
      subject: `Update on your offer from ${orgName}`,
      text: `${orgName} updated the status of an offer on Offerprint. Log in to view details.`,
    }).catch(() => undefined);
  }

  if (row.offerStatus === "Accepted" && row.candidateUserId) {
    await notifyCoordinatorsOfWithdrawal({ candidateUserId: row.candidateUserId, orgName, reason });
  }
}
