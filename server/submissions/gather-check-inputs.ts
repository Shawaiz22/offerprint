import "server-only";
import { and, eq, isNull, ne } from "drizzle-orm";
import type { SubmissionCheckContext } from "@/lib/checks/types";
import { normalizeName, SIGNED_PAYLOAD_VERSION, verifyOfferSignature } from "@/lib/crypto/offer-signature";
import { getEnv } from "@/lib/env";
import { getDb, type AppDb } from "@/server/db";
import { offer, organization, orgDomain, sanction, submission } from "@/server/db/schema";

export type SubmissionLookups = Pick<
  SubmissionCheckContext,
  | "matchedByCodeOffer"
  | "matchedIssuerOrg"
  | "domainBlocklisted"
  | "nameMatchedOrgDomain"
  | "fileSeenOnOtherAccountOfferIds"
  | "fingerprintSeenOnOtherAccountOfferIds"
>;

export interface SubmissionLookupParams {
  uploaderUserId: string;
  issuerDomain: string;
  issuerName: string;
  offerCode: string | null;
  fileSha256: string;
  fingerprint: string;
}

const ORG_COLUMNS = {
  id: organization.id,
  displayName: organization.displayName,
  primaryDomain: organization.primaryDomain,
  status: organization.status,
};

async function findIssuedOfferByCode(db: AppDb, offerCode: string | null) {
  if (!offerCode) {
    return null;
  }
  const [row] = await db
    .select()
    .from(offer)
    .where(and(eq(offer.code, offerCode), eq(offer.source, "issued"), isNull(offer.deletedAt)))
    .limit(1);
  if (!row) {
    return null;
  }

  const signatureValid =
    row.signature && row.orgId
      ? verifyOfferSignature(
          {
            version: row.signedPayloadVersion ?? SIGNED_PAYLOAD_VERSION,
            code: row.code,
            orgId: row.orgId,
            issuerDomain: row.issuerDomain,
            candidateName: row.candidateName ?? "",
            role: row.role,
            annualCtc: row.annualCtc,
            annualFixed: row.annualFixed,
            annualVariable: row.annualVariable,
            offerDate: row.offerDate,
            joiningDate: row.joiningDate,
            expiresOn: row.expiresOn,
          },
          row.signature,
          getEnv().OFFERPRINT_SIGNING_PUBLIC_KEY,
        )
      : false;

  return {
    id: row.id,
    code: row.code,
    orgId: row.orgId,
    issuerDomain: row.issuerDomain,
    issuerNameAtIssue: row.issuerNameAtIssue,
    candidateUserId: row.candidateUserId,
    candidateEmail: row.candidateEmail,
    candidateName: row.candidateName,
    role: row.role,
    annualCtc: row.annualCtc,
    annualFixed: row.annualFixed,
    annualVariable: row.annualVariable,
    offerDate: row.offerDate,
    joiningDate: row.joiningDate,
    signatureValid,
  };
}

async function findIssuerOrg(db: AppDb, issuerDomain: string) {
  const [domainRow] = await db
    .select({ orgId: orgDomain.orgId })
    .from(orgDomain)
    .where(eq(orgDomain.domain, issuerDomain))
    .limit(1);

  const condition = domainRow
    ? eq(organization.id, domainRow.orgId)
    : eq(organization.primaryDomain, issuerDomain);
  const [orgRow] = await db.select(ORG_COLUMNS).from(organization).where(condition).limit(1);
  return orgRow ?? null;
}

/** Finds the verified org whose name the letter claims, so a different sending domain can be flagged. */
async function findNameMatchedOrgDomain(db: AppDb, issuerName: string): Promise<string | null> {
  const verifiedOrgs = await db
    .select({ displayName: organization.displayName, primaryDomain: organization.primaryDomain })
    .from(organization)
    .where(eq(organization.status, "verified"));

  const wanted = normalizeName(issuerName);
  const match = verifiedOrgs.find((o) => {
    const normOrg = normalizeName(o.displayName);
    return normOrg === wanted || normOrg.includes(wanted) || wanted.includes(normOrg);
  });
  return match?.primaryDomain ?? null;
}

async function isDomainBlocklisted(db: AppDb, issuerDomain: string): Promise<boolean> {
  const [row] = await db
    .select({ id: sanction.id })
    .from(sanction)
    .where(
      and(
        eq(sanction.subjectType, "domain"),
        eq(sanction.domain, issuerDomain),
        eq(sanction.level, "blacklist"),
        isNull(sanction.liftedAt),
      ),
    )
    .limit(1);
  return Boolean(row);
}

async function findFileSeenOnOtherAccounts(db: AppDb, params: SubmissionLookupParams) {
  const bySubmission = await db
    .select({ offerId: submission.offerId })
    .from(submission)
    .where(
      and(eq(submission.fileSha256, params.fileSha256), ne(submission.uploaderUserId, params.uploaderUserId)),
    );
  const byIssuedLetter = await db
    .select({ id: offer.id })
    .from(offer)
    .where(
      and(
        eq(offer.letterSha256, params.fileSha256),
        ne(offer.candidateUserId, params.uploaderUserId),
        isNull(offer.deletedAt),
      ),
    );
  return [...bySubmission.map((r) => r.offerId), ...byIssuedLetter.map((r) => r.id)];
}

async function findFingerprintSeenOnOtherAccounts(db: AppDb, params: SubmissionLookupParams) {
  const rows = await db
    .select({ id: offer.id })
    .from(offer)
    .where(
      and(
        eq(offer.fingerprint, params.fingerprint),
        ne(offer.candidateUserId, params.uploaderUserId),
        isNull(offer.deletedAt),
      ),
    );
  return rows.map((r) => r.id);
}

/** Looks up every stored fact the deterministic checks need: issued offer, issuer org, blocklist and duplicates on other accounts. */
export async function gatherSubmissionLookups(params: SubmissionLookupParams): Promise<SubmissionLookups> {
  const db = getDb();
  const matchedByCodeOffer = await findIssuedOfferByCode(db, params.offerCode);
  const matchedIssuerOrg = await findIssuerOrg(db, params.issuerDomain);
  const nameMatchedOrgDomain = await findNameMatchedOrgDomain(db, params.issuerName);
  const domainBlocklisted = await isDomainBlocklisted(db, params.issuerDomain);
  const fileSeenOnOtherAccountOfferIds = await findFileSeenOnOtherAccounts(db, params);
  const fingerprintSeenOnOtherAccountOfferIds = await findFingerprintSeenOnOtherAccounts(db, params);

  return {
    matchedByCodeOffer,
    matchedIssuerOrg,
    domainBlocklisted,
    nameMatchedOrgDomain,
    fileSeenOnOtherAccountOfferIds,
    fingerprintSeenOnOtherAccountOfferIds,
  };
}
