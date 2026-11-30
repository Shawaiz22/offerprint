import {
  date,
  index,
  integer,
  jsonb,
  pgTable,
  text,
  timestamp,
  uuid,
} from "drizzle-orm/pg-core";
import { candidateFlagEnum, disputeKindEnum, disputeStatusEnum, offerBatchStatusEnum, offerSourceEnum, offerStatusEnum, verificationRequestStatusEnum, verificationStatusEnum } from "./enums";
import { document, user } from "./identity";
import { membership, organization } from "./organizations";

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
