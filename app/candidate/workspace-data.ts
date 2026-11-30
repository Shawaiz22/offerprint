import "server-only";
import { and, desc, eq, inArray, isNull, lte, or } from "drizzle-orm";
import { getDb } from "@/server/db";
import {
  consentRequest,
  dataAccessLog,
  offer,
  organization,
  shareLink,
  submission,
  userEmail,
} from "@/server/db/schema";

/** Loads the candidate's visible offers, with the submission id for each uploaded one. */
export async function loadCandidateOffers(userId: string) {
  const db = getDb();
  const offers = await db
    .select()
    .from(offer)
    .where(
      and(
        eq(offer.candidateUserId, userId),
        isNull(offer.deletedAt),
        or(isNull(offer.sendAfter), lte(offer.sendAfter, new Date())),
      ),
    )
    .orderBy(desc(offer.createdAt));
  const subs = await db
    .select({ id: submission.id, offerId: submission.offerId })
    .from(submission)
    .where(eq(submission.uploaderUserId, userId));
  return { offers, offerToSubId: new Map(subs.map((s) => [s.offerId, s.id])) };
}

/** Loads consent requests addressed to the candidate by user id or any verified email. */
export async function loadCandidateRequests(userId: string) {
  const db = getDb();
  const emails = await db
    .select({ email: userEmail.email })
    .from(userEmail)
    .where(eq(userEmail.userId, userId));
  const emailList = emails.map((e) => e.email);
  return db
    .select({ req: consentRequest, orgName: organization.displayName })
    .from(consentRequest)
    .innerJoin(organization, eq(consentRequest.requesterOrgId, organization.id))
    .where(
      or(
        eq(consentRequest.candidateUserId, userId),
        emailList.length > 0 ? inArray(consentRequest.candidateEmail, emailList) : undefined,
      ),
    )
    .orderBy(desc(consentRequest.createdAt));
}

/** Loads the candidate's share links with the offer they point at. */
export async function loadCandidateShareLinks(userId: string) {
  return getDb()
    .select({ link: shareLink, code: offer.code, issuer: offer.issuerNameAtIssue })
    .from(shareLink)
    .innerJoin(offer, eq(shareLink.offerId, offer.id))
    .where(eq(shareLink.candidateUserId, userId))
    .orderBy(desc(shareLink.createdAt));
}

/** Loads the 20 most recent times an organization viewed the candidate's data. */
export async function loadCandidateAccessLogs(userId: string) {
  return getDb()
    .select({ log: dataAccessLog, orgName: organization.displayName, offerCode: offer.code })
    .from(dataAccessLog)
    .innerJoin(organization, eq(dataAccessLog.viewerOrgId, organization.id))
    .innerJoin(offer, eq(dataAccessLog.offerId, offer.id))
    .where(eq(dataAccessLog.candidateUserId, userId))
    .orderBy(desc(dataAccessLog.at))
    .limit(20);
}
