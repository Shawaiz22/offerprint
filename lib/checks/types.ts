import type { OfferLetterExtraction } from "@/lib/ai/schemas";
import type { OfferStatus } from "@/lib/offers/status-rules";

type CheckStrength = "proven" | "strong" | "weak";
export type FieldVerificationResult = "verified" | "mismatch" | "unverified";

export interface OfferCheckItem {
  code: string;
  strength: CheckStrength;
  passed: boolean;
  detail: string;
  evidenceIds: string[];
}

interface IssuedOfferForCheck {
  id: string;
  code: string;
  orgId: string | null;
  issuerDomain: string;
  issuerNameAtIssue: string;
  candidateUserId: string | null;
  candidateEmail: string | null;
  candidateName: string | null;
  role: string;
  annualCtc: number;
  annualFixed: number;
  annualVariable: number | null;
  offerDate: string;
  joiningDate: string | null;
  signatureValid: boolean;
}

export interface SubmissionCheckContext {
  uploaderUserId: string;
  candidateName: string;
  role: string;
  annualCtc: number;
  annualFixed: number;
  annualVariable: number | null;
  offerDate: string;
  joiningDate: string | null;
  expiryDate: string | null;
  offerCode: string | null;
  issuerName: string | null;
  issuerEmail: string | null;
  issuerWebsite: string | null;
  offerStatus?: OfferStatus;
  pdfTextLayer?: string;
  extraction: OfferLetterExtraction;
  matchedByCodeOffer: IssuedOfferForCheck | null;
  matchedIssuerOrg: {
    id: string;
    displayName: string;
    primaryDomain: string;
    status: string;
  } | null;
  domainBlocklisted: boolean;
  nameMatchedOrgDomain: string | null;
  fileSeenOnOtherAccountOfferIds: string[];
  fingerprintSeenOnOtherAccountOfferIds: string[];
  issuerRejectedReason: string | null;
  roleMedianCtc?: { median: number; count: number } | null;
  now?: Date;
}
