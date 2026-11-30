import {
  pgEnum,
  pgSequence,
} from "drizzle-orm/pg-core";

export const offerCodeSeq = pgSequence("offer_code_seq", {
  startWith: 1,
  increment: 1,
});

export const userKindEnum = pgEnum("user_kind", ["candidate", "staff", "platform_admin"]);
export const userEmailKindEnum = pgEnum("user_email_kind", [
  "primary",
  "personal",
  "work",
  "college",
]);
export const orgTypeEnum = pgEnum("org_type", ["company", "agency", "institution"]);
export const registrationKindEnum = pgEnum("registration_kind", ["cin", "llpin", "gstin"]);
export const orgStatusEnum = pgEnum("org_status", [
  "pending",
  "needs_info",
  "verified",
  "rejected",
  "suspended",
]);
export const domainVerifiedViaEnum = pgEnum("domain_verified_via", ["admin_review", "dns_txt"]);
export const orgClaimKindEnum = pgEnum("org_claim_kind", ["new_org", "takeover"]);
export const orgClaimStatusEnum = pgEnum("org_claim_status", [
  "pending",
  "submitted",
  "needs_info",
  "approved",
  "rejected",
  "expired",
]);
export const membershipRoleEnum = pgEnum("membership_role", ["owner", "admin", "member"]);
export const membershipStatusEnum = pgEnum("membership_status", [
  "pending",
  "active",
  "rejected",
  "removed",
]);
export const orgChangeFieldEnum = pgEnum("org_change_field", [
  "legal_name",
  "registration_id",
  "primary_domain",
  "extra_domain",
]);
export const orgChangeStatusEnum = pgEnum("org_change_status", [
  "pending",
  "needs_info",
  "approved",
  "rejected",
  "cancelled",
]);
export const documentKindEnum = pgEnum("document_kind", [
  "offer_letter",
  "issued_letter",
  "authorization",
  "registration",
  "change_proof",
  "evidence",
  "logo",
]);
export const offerBatchStatusEnum = pgEnum("offer_batch_status", ["scheduled", "sent", "undone"]);
export const offerSourceEnum = pgEnum("offer_source", ["issued", "uploaded"]);
export const offerStatusEnum = pgEnum("offer_status", [
  "Offered",
  "Accepted",
  "Declined",
  "Withdrawn",
  "Joined",
]);
export const verificationStatusEnum = pgEnum("verification_status", [
  "Verified",
  "Pending Verification",
  "Rejected",
  "Expired",
]);
export const candidateFlagEnum = pgEnum("candidate_flag", ["not_me", "details_wrong"]);
export const verificationRequestStatusEnum = pgEnum("verification_request_status", [
  "open",
  "confirmed",
  "rejected",
]);
export const disputeKindEnum = pgEnum("dispute_kind", [
  "not_me",
  "details_wrong",
  "withdrawal",
  "rejection",
  "joined",
]);
export const disputeStatusEnum = pgEnum("dispute_status", [
  "open",
  "resolved_for_raiser",
  "resolved_against_raiser",
]);
export const consentRequestStatusEnum = pgEnum("consent_request_status", [
  "pending",
  "approved",
  "declined",
  "revoked",
  "expired",
]);
export const accessViaEnum = pgEnum("access_via", ["consent", "share_link"]);
export const fraudCaseSourceEnum = pgEnum("fraud_case_source", ["user", "system"]);
export const fraudTargetTypeEnum = pgEnum("fraud_target_type", [
  "candidate",
  "staff",
  "organization",
  "domain",
]);
export const fraudCaseStatusEnum = pgEnum("fraud_case_status", [
  "reported",
  "under_review",
  "awaiting_response",
  "decided",
  "appealed",
  "closed",
]);
export const companyResponseEnum = pgEnum("company_response", ["acted_alone", "authorized"]);
export const caseDecisionEnum = pgEnum("case_decision", [
  "dismissed",
  "warning",
  "suspension",
  "blacklist",
]);
export const appealDecisionEnum = pgEnum("appeal_decision", ["upheld", "reinstated"]);
export const evidenceStrengthEnum = pgEnum("evidence_strength", ["proven", "strong", "weak"]);
export const sanctionSubjectTypeEnum = pgEnum("sanction_subject_type", [
  "user",
  "organization",
  "domain",
]);
export const sanctionLevelEnum = pgEnum("sanction_level", [
  "freeze",
  "warning",
  "suspension",
  "blacklist",
]);
