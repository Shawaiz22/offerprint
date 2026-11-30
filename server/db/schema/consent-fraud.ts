import { desc } from "drizzle-orm";
import {
  boolean,
  index,
  pgTable,
  text,
  timestamp,
  uuid,
} from "drizzle-orm/pg-core";
import { accessViaEnum, appealDecisionEnum, caseDecisionEnum, companyResponseEnum, consentRequestStatusEnum, evidenceStrengthEnum, fraudCaseSourceEnum, fraudCaseStatusEnum, fraudTargetTypeEnum, sanctionLevelEnum, sanctionSubjectTypeEnum } from "./enums";
import { document, user } from "./identity";
import { membership, organization } from "./organizations";
import { offer } from "./offers";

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
