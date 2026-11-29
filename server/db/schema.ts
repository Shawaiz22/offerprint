import { desc, sql } from "drizzle-orm";
import {
  bigserial,
  boolean,
  check,
  customType,
  date,
  index,
  integer,
  jsonb,
  pgEnum,
  pgSequence,
  pgTable,
  text,
  timestamp,
  uniqueIndex,
  uuid,
} from "drizzle-orm/pg-core";

const bytea = customType<{ data: Buffer; driverData: Buffer }>({
  dataType() {
    return "bytea";
  },
});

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

export const user = pgTable(
  "user",
  {
    id: text("id").primaryKey(),
    name: text("name").notNull(),
    email: text("email").notNull().unique(),
    emailVerified: boolean("email_verified").notNull().default(false),
    image: text("image"),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
    kind: userKindEnum("kind").notNull().default("candidate"),
    phone: text("phone").notNull().default(""),
    phoneHash: text("phone_hash").notNull().default(""),
    designation: text("designation"),
    isDemo: boolean("is_demo").notNull().default(false),
    deletionScheduledAt: timestamp("deletion_scheduled_at", { withTimezone: true }),
    deletedAt: timestamp("deleted_at", { withTimezone: true }),
  },
  (table) => [index("user_phone_hash_idx").on(table.phoneHash)],
);

export const session = pgTable("session", {
  id: text("id").primaryKey(),
  expiresAt: timestamp("expires_at", { withTimezone: true }).notNull(),
  token: text("token").notNull().unique(),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  ipAddress: text("ip_address"),
  userAgent: text("user_agent"),
  userId: text("user_id")
    .notNull()
    .references(() => user.id, { onDelete: "cascade" }),
});

export const account = pgTable("account", {
  id: text("id").primaryKey(),
  accountId: text("account_id").notNull(),
  providerId: text("provider_id").notNull(),
  userId: text("user_id")
    .notNull()
    .references(() => user.id, { onDelete: "cascade" }),
  accessToken: text("access_token"),
  refreshToken: text("refresh_token"),
  idToken: text("id_token"),
  accessTokenExpiresAt: timestamp("access_token_expires_at", { withTimezone: true }),
  refreshTokenExpiresAt: timestamp("refresh_token_expires_at", { withTimezone: true }),
  scope: text("scope"),
  password: text("password"),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
});

export const verification = pgTable("verification", {
  id: text("id").primaryKey(),
  identifier: text("identifier").notNull(),
  value: text("value").notNull(),
  expiresAt: timestamp("expires_at", { withTimezone: true }).notNull(),
  createdAt: timestamp("created_at", { withTimezone: true }).defaultNow(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).defaultNow(),
});

export const userEmail = pgTable(
  "user_email",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    userId: text("user_id")
      .notNull()
      .references(() => user.id, { onDelete: "cascade" }),
    email: text("email").notNull().unique(),
    kind: userEmailKindEnum("kind").notNull(),
    verifiedAt: timestamp("verified_at", { withTimezone: true }),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [index("user_email_user_id_idx").on(table.userId)],
);

export const document = pgTable(
  "document",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    ownerUserId: text("owner_user_id").references(() => user.id, { onDelete: "set null" }),
    orgId: uuid("org_id"),
    kind: documentKindEnum("kind").notNull(),
    mime: text("mime").notNull(),
    sizeBytes: integer("size_bytes").notNull(),
    sha256: text("sha256").notNull(),
    ciphertext: bytea("ciphertext").notNull(),
    iv: bytea("iv").notNull(),
    authTag: bytea("auth_tag").notNull(),
    deletedAt: timestamp("deleted_at", { withTimezone: true }),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [index("document_sha256_idx").on(table.sha256)],
);

export const organization = pgTable(
  "organization",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    type: orgTypeEnum("type").notNull(),
    displayName: text("display_name").notNull(),
    legalName: text("legal_name"),
    registrationId: text("registration_id"),
    registrationKind: registrationKindEnum("registration_kind"),
    website: text("website"),
    address: text("address"),
    phone: text("phone"),
    description: text("description"),
    logoDocumentId: uuid("logo_document_id").references(() => document.id, {
      onDelete: "set null",
    }),
    primaryDomain: text("primary_domain").notNull().unique(),
    status: orgStatusEnum("status").notNull().default("pending"),
    verifiedAt: timestamp("verified_at", { withTimezone: true }),
    dnsVerifiedAt: timestamp("dns_verified_at", { withTimezone: true }),
    undoWindowMinutes: integer("undo_window_minutes").notNull().default(10),
    isDemo: boolean("is_demo").notNull().default(false),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    check(
      "organization_undo_window_check",
      sql`${table.undoWindowMinutes} >= 5 AND ${table.undoWindowMinutes} <= 60`,
    ),
  ],
);

export const orgDomain = pgTable("org_domain", {
  id: uuid("id").defaultRandom().primaryKey(),
  orgId: uuid("org_id")
    .notNull()
    .references(() => organization.id, { onDelete: "cascade" }),
  domain: text("domain").notNull().unique(),
  verifiedVia: domainVerifiedViaEnum("verified_via").notNull(),
  verifiedAt: timestamp("verified_at", { withTimezone: true }).notNull().defaultNow(),
});

export const orgClaim = pgTable(
  "org_claim",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    kind: orgClaimKindEnum("kind").notNull(),
    domain: text("domain").notNull(),
    orgId: uuid("org_id")
      .notNull()
      .references(() => organization.id, { onDelete: "cascade" }),
    claimantUserId: text("claimant_user_id")
      .notNull()
      .references(() => user.id, { onDelete: "cascade" }),
    status: orgClaimStatusEnum("status").notNull().default("pending"),
    dnsToken: text("dns_token").notNull(),
    authorizationDocumentId: uuid("authorization_document_id").references(() => document.id, {
      onDelete: "set null",
    }),
    registrationDocumentId: uuid("registration_document_id").references(() => document.id, {
      onDelete: "set null",
    }),
    reviewerId: text("reviewer_id").references(() => user.id, { onDelete: "set null" }),
    decisionReason: text("decision_reason"),
    expiresAt: timestamp("expires_at", { withTimezone: true }).notNull(),
    decidedAt: timestamp("decided_at", { withTimezone: true }),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [index("org_claim_domain_status_idx").on(table.domain, table.status)],
);

export const membership = pgTable(
  "membership",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    orgId: uuid("org_id")
      .notNull()
      .references(() => organization.id, { onDelete: "cascade" }),
    userId: text("user_id")
      .notNull()
      .references(() => user.id, { onDelete: "cascade" }),
    role: membershipRoleEnum("role").notNull().default("member"),
    permissions: text("permissions").array().notNull().default(sql`'{}'::text[]`),
    status: membershipStatusEnum("status").notNull().default("pending"),
    invitedBy: text("invited_by").references(() => user.id, { onDelete: "set null" }),
    approvedBy: text("approved_by").references(() => user.id, { onDelete: "set null" }),
    endedAt: timestamp("ended_at", { withTimezone: true }),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    uniqueIndex("membership_one_active_per_user_idx")
      .on(table.userId)
      .where(sql`${table.status} = 'active'`),
  ],
);

export const orgChangeRequest = pgTable("org_change_request", {
  id: uuid("id").defaultRandom().primaryKey(),
  orgId: uuid("org_id")
    .notNull()
    .references(() => organization.id, { onDelete: "cascade" }),
  field: orgChangeFieldEnum("field").notNull(),
  oldValue: text("old_value").notNull(),
  newValue: text("new_value").notNull(),
  reason: text("reason").notNull(),
  proofDocumentId: uuid("proof_document_id")
    .notNull()
    .references(() => document.id, { onDelete: "restrict" }),
  status: orgChangeStatusEnum("status").notNull().default("pending"),
  requestedBy: text("requested_by")
    .notNull()
    .references(() => user.id, { onDelete: "cascade" }),
  reviewerId: text("reviewer_id").references(() => user.id, { onDelete: "set null" }),
  decisionReason: text("decision_reason"),
  decidedAt: timestamp("decided_at", { withTimezone: true }),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
});

export const offerBatch = pgTable("offer_batch", {
  id: uuid("id").defaultRandom().primaryKey(),
  orgId: uuid("org_id")
    .notNull()
    .references(() => organization.id, { onDelete: "cascade" }),
  createdBy: uuid("created_by")
    .notNull()
    .references(() => membership.id, { onDelete: "restrict" }),
  rowCount: integer("row_count").notNull(),
  status: offerBatchStatusEnum("status").notNull().default("scheduled"),
  sendAfter: timestamp("send_after", { withTimezone: true }).notNull(),
  sentAt: timestamp("sent_at", { withTimezone: true }),
  qstashMessageId: text("qstash_message_id"),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
});

export const offer = pgTable(
  "offer",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    code: text("code").notNull().unique(),
    verifyToken: text("verify_token").notNull().unique(),
    source: offerSourceEnum("source").notNull(),
    orgId: uuid("org_id").references(() => organization.id, { onDelete: "set null" }),
    issuerDomain: text("issuer_domain").notNull(),
    issuerNameAtIssue: text("issuer_name_at_issue").notNull(),
    batchId: uuid("batch_id").references(() => offerBatch.id, { onDelete: "set null" }),
    issuedByMembershipId: uuid("issued_by_membership_id").references(() => membership.id, {
      onDelete: "set null",
    }),
    candidateUserId: text("candidate_user_id").references(() => user.id, { onDelete: "set null" }),
    candidateEmail: text("candidate_email"),
    candidateName: text("candidate_name"),
    role: text("role").notNull(),
    location: text("location"),
    annualCtc: integer("annual_ctc").notNull(),
    annualFixed: integer("annual_fixed").notNull(),
    annualVariable: integer("annual_variable"),
    offerDate: date("offer_date").notNull(),
    joiningDate: date("joining_date"),
    expiresOn: date("expires_on"),
    offerStatus: offerStatusEnum("offer_status").notNull().default("Offered"),
    verificationStatus: verificationStatusEnum("verification_status").notNull(),
    statusReason: text("status_reason"),
    joinedConfirmedAt: timestamp("joined_confirmed_at", { withTimezone: true }),
    candidateFlag: candidateFlagEnum("candidate_flag"),
    signature: text("signature"),
    signedPayloadVersion: integer("signed_payload_version"),
    letterDocumentId: uuid("letter_document_id").references(() => document.id, {
      onDelete: "set null",
    }),
    letterSha256: text("letter_sha256"),
    sendAfter: timestamp("send_after", { withTimezone: true }),
    sentAt: timestamp("sent_at", { withTimezone: true }),
    deletedAt: timestamp("deleted_at", { withTimezone: true }),
    fingerprint: text("fingerprint").notNull(),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    index("offer_candidate_user_id_idx").on(table.candidateUserId),
    index("offer_candidate_email_idx").on(table.candidateEmail),
    index("offer_org_id_offer_status_idx").on(table.orgId, table.offerStatus),
    index("offer_org_id_role_idx").on(table.orgId, table.role),
    index("offer_fingerprint_idx").on(table.fingerprint),
    index("offer_letter_sha256_idx").on(table.letterSha256),
    index("offer_verification_status_expires_on_idx").on(table.verificationStatus, table.expiresOn),
  ],
);

export const submission = pgTable(
  "submission",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    offerId: uuid("offer_id")
      .notNull()
      .references(() => offer.id, { onDelete: "cascade" }),
    uploaderUserId: text("uploader_user_id")
      .notNull()
      .references(() => user.id, { onDelete: "cascade" }),
    documentId: uuid("document_id")
      .notNull()
      .references(() => document.id, { onDelete: "restrict" }),
    fileSha256: text("file_sha256").notNull(),
    extracted: jsonb("extracted").notNull(),
    corrected: jsonb("corrected"),
    checks: jsonb("checks").notNull(),
    fieldResults: jsonb("field_results").notNull(),
    explanation: jsonb("explanation"),
    matchedOfferId: uuid("matched_offer_id").references(() => offer.id, { onDelete: "set null" }),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    index("submission_file_sha256_idx").on(table.fileSha256),
    index("submission_uploader_user_id_idx").on(table.uploaderUserId),
  ],
);

export const verificationRequest = pgTable(
  "verification_request",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    offerId: uuid("offer_id")
      .notNull()
      .references(() => offer.id, { onDelete: "cascade" }),
    submissionId: uuid("submission_id")
      .notNull()
      .references(() => submission.id, { onDelete: "cascade" }),
    domain: text("domain").notNull(),
    orgId: uuid("org_id").references(() => organization.id, { onDelete: "set null" }),
    status: verificationRequestStatusEnum("status").notNull().default("open"),
    reminderCount: integer("reminder_count").notNull().default(0),
    lastRemindedAt: timestamp("last_reminded_at", { withTimezone: true }),
    decidedBy: uuid("decided_by").references(() => membership.id, { onDelete: "set null" }),
    decisionReason: text("decision_reason"),
    invitedHrEmail: text("invited_hr_email"),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    index("verification_request_domain_status_idx").on(table.domain, table.status),
    index("verification_request_org_id_status_idx").on(table.orgId, table.status),
  ],
);

export const dispute = pgTable("dispute", {
  id: uuid("id").defaultRandom().primaryKey(),
  offerId: uuid("offer_id")
    .notNull()
    .references(() => offer.id, { onDelete: "cascade" }),
  raisedByUserId: text("raised_by_user_id")
    .notNull()
    .references(() => user.id, { onDelete: "cascade" }),
  kind: disputeKindEnum("kind").notNull(),
  text: text("text").notNull(),
  evidenceDocumentId: uuid("evidence_document_id").references(() => document.id, {
    onDelete: "set null",
  }),
  status: disputeStatusEnum("status").notNull().default("open"),
  resolvedBy: text("resolved_by").references(() => user.id, { onDelete: "set null" }),
  resolution: text("resolution"),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
});

export const consentRequest = pgTable("consent_request", {
  id: uuid("id").defaultRandom().primaryKey(),
  requesterMembershipId: uuid("requester_membership_id")
    .notNull()
    .references(() => membership.id, { onDelete: "cascade" }),
  requesterOrgId: uuid("requester_org_id")
    .notNull()
    .references(() => organization.id, { onDelete: "cascade" }),
  candidateEmail: text("candidate_email").notNull(),
  candidateUserId: text("candidate_user_id").references(() => user.id, { onDelete: "set null" }),
  requestedFields: text("requested_fields").array().notNull(),
  purpose: text("purpose").notNull(),
  status: consentRequestStatusEnum("status").notNull().default("pending"),
  expiresAt: timestamp("expires_at", { withTimezone: true }).notNull(),
  decidedAt: timestamp("decided_at", { withTimezone: true }),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
});

export const consentGrant = pgTable("consent_grant", {
  id: uuid("id").defaultRandom().primaryKey(),
  consentRequestId: uuid("consent_request_id")
    .notNull()
    .references(() => consentRequest.id, { onDelete: "cascade" }),
  offerId: uuid("offer_id")
    .notNull()
    .references(() => offer.id, { onDelete: "cascade" }),
  fields: text("fields").array().notNull(),
  expiresAt: timestamp("expires_at", { withTimezone: true }).notNull(),
  revokedAt: timestamp("revoked_at", { withTimezone: true }),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
});

export const shareLink = pgTable("share_link", {
  id: uuid("id").defaultRandom().primaryKey(),
  offerId: uuid("offer_id")
    .notNull()
    .references(() => offer.id, { onDelete: "cascade" }),
  candidateUserId: text("candidate_user_id")
    .notNull()
    .references(() => user.id, { onDelete: "cascade" }),
  tokenHash: text("token_hash").notNull().unique(),
  fields: text("fields").array().notNull(),
  expiresAt: timestamp("expires_at", { withTimezone: true }).notNull(),
  revokedAt: timestamp("revoked_at", { withTimezone: true }),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
});

export const dataAccessLog = pgTable(
  "data_access_log",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    viewerUserId: text("viewer_user_id")
      .notNull()
      .references(() => user.id, { onDelete: "cascade" }),
    viewerOrgId: uuid("viewer_org_id")
      .notNull()
      .references(() => organization.id, { onDelete: "cascade" }),
    candidateUserId: text("candidate_user_id")
      .notNull()
      .references(() => user.id, { onDelete: "cascade" }),
    offerId: uuid("offer_id")
      .notNull()
      .references(() => offer.id, { onDelete: "cascade" }),
    fields: text("fields").array().notNull(),
    via: accessViaEnum("via").notNull(),
    at: timestamp("at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [index("data_access_log_candidate_at_idx").on(table.candidateUserId, desc(table.at))],
);

export const fraudCase = pgTable("fraud_case", {
  id: uuid("id").defaultRandom().primaryKey(),
  source: fraudCaseSourceEnum("source").notNull(),
  reportedByUserId: text("reported_by_user_id").references(() => user.id, { onDelete: "set null" }),
  targetType: fraudTargetTypeEnum("target_type").notNull(),
  targetUserId: text("target_user_id").references(() => user.id, { onDelete: "set null" }),
  targetOrgId: uuid("target_org_id").references(() => organization.id, { onDelete: "set null" }),
  targetDomain: text("target_domain"),
  offerId: uuid("offer_id").references(() => offer.id, { onDelete: "set null" }),
  description: text("description").notNull(),
  status: fraudCaseStatusEnum("status").notNull().default("reported"),
  selfReported: boolean("self_reported").notNull().default(false),
  companyResponse: companyResponseEnum("company_response"),
  targetResponse: text("target_response"),
  responseDueAt: timestamp("response_due_at", { withTimezone: true }),
  decision: caseDecisionEnum("decision"),
  decisionReason: text("decision_reason"),
  decidedBy: text("decided_by").references(() => user.id, { onDelete: "set null" }),
  decidedAt: timestamp("decided_at", { withTimezone: true }),
  fraudPeriodStart: timestamp("fraud_period_start", { withTimezone: true }),
  fraudPeriodEnd: timestamp("fraud_period_end", { withTimezone: true }),
  appealText: text("appeal_text"),
  appealFiledAt: timestamp("appeal_filed_at", { withTimezone: true }),
  appealDecision: appealDecisionEnum("appeal_decision"),
  appealDecidedBy: text("appeal_decided_by").references(() => user.id, { onDelete: "set null" }),
  appealDecidedAt: timestamp("appeal_decided_at", { withTimezone: true }),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
});

export const caseEvidence = pgTable("case_evidence", {
  id: uuid("id").defaultRandom().primaryKey(),
  caseId: uuid("case_id")
    .notNull()
    .references(() => fraudCase.id, { onDelete: "cascade" }),
  documentId: uuid("document_id").references(() => document.id, { onDelete: "set null" }),
  note: text("note").notNull(),
  strength: evidenceStrengthEnum("strength").notNull(),
  addedBy: text("added_by")
    .notNull()
    .references(() => user.id, { onDelete: "cascade" }),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
});

export const sanction = pgTable(
  "sanction",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    subjectType: sanctionSubjectTypeEnum("subject_type").notNull(),
    userId: text("user_id").references(() => user.id, { onDelete: "set null" }),
    orgId: uuid("org_id").references(() => organization.id, { onDelete: "set null" }),
    domain: text("domain"),
    phoneHash: text("phone_hash"),
    level: sanctionLevelEnum("level").notNull(),
    startsAt: timestamp("starts_at", { withTimezone: true }).notNull().defaultNow(),
    endsAt: timestamp("ends_at", { withTimezone: true }),
    reviewAt: timestamp("review_at", { withTimezone: true }),
    caseId: uuid("case_id")
      .notNull()
      .references(() => fraudCase.id, { onDelete: "cascade" }),
    liftedAt: timestamp("lifted_at", { withTimezone: true }),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    index("sanction_phone_hash_idx").on(table.phoneHash),
    index("sanction_org_id_idx").on(table.orgId),
    index("sanction_domain_idx").on(table.domain),
    index("sanction_user_id_idx").on(table.userId),
  ],
);

export const auditEntry = pgTable("audit_entry", {
  seq: bigserial("seq", { mode: "number" }).primaryKey(),
  at: timestamp("at", { withTimezone: true }).notNull().defaultNow(),
  actorUserId: text("actor_user_id").references(() => user.id, { onDelete: "set null" }),
  actorRole: text("actor_role").notNull(),
  action: text("action").notNull(),
  entityType: text("entity_type").notNull(),
  entityId: text("entity_id").notNull(),
  payload: jsonb("payload").$type<Record<string, unknown>>().notNull(),
  prevHash: text("prev_hash").notNull(),
  hash: text("hash").notNull(),
});

export const notification = pgTable(
  "notification",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    userId: text("user_id")
      .notNull()
      .references(() => user.id, { onDelete: "cascade" }),
    type: text("type").notNull(),
    title: text("title").notNull(),
    body: text("body").notNull(),
    href: text("href").notNull(),
    readAt: timestamp("read_at", { withTimezone: true }),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    index("notification_user_read_created_idx").on(
      table.userId,
      table.readAt,
      desc(table.createdAt),
    ),
  ],
);

export const aiCache = pgTable("ai_cache", {
  key: text("key").primaryKey(),
  value: jsonb("value").notNull(),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
});
