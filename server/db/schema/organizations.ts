import { sql } from "drizzle-orm";
import {
  boolean,
  check,
  index,
  integer,
  pgTable,
  text,
  timestamp,
  uniqueIndex,
  uuid,
} from "drizzle-orm/pg-core";
import { domainVerifiedViaEnum, membershipRoleEnum, membershipStatusEnum, orgChangeFieldEnum, orgChangeStatusEnum, orgClaimKindEnum, orgClaimStatusEnum, orgStatusEnum, orgTypeEnum, registrationKindEnum } from "./enums";
import { document, user } from "./identity";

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
