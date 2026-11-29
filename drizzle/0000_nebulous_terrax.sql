CREATE TYPE "public"."access_via" AS ENUM('consent', 'share_link');--> statement-breakpoint
CREATE TYPE "public"."appeal_decision" AS ENUM('upheld', 'reinstated');--> statement-breakpoint
CREATE TYPE "public"."candidate_flag" AS ENUM('not_me', 'details_wrong');--> statement-breakpoint
CREATE TYPE "public"."case_decision" AS ENUM('dismissed', 'warning', 'suspension', 'blacklist');--> statement-breakpoint
CREATE TYPE "public"."company_response" AS ENUM('acted_alone', 'authorized');--> statement-breakpoint
CREATE TYPE "public"."consent_request_status" AS ENUM('pending', 'approved', 'declined', 'revoked', 'expired');--> statement-breakpoint
CREATE TYPE "public"."dispute_kind" AS ENUM('not_me', 'details_wrong', 'withdrawal', 'rejection', 'joined');--> statement-breakpoint
CREATE TYPE "public"."dispute_status" AS ENUM('open', 'resolved_for_raiser', 'resolved_against_raiser');--> statement-breakpoint
CREATE TYPE "public"."document_kind" AS ENUM('offer_letter', 'issued_letter', 'authorization', 'registration', 'change_proof', 'evidence', 'logo');--> statement-breakpoint
CREATE TYPE "public"."domain_verified_via" AS ENUM('admin_review', 'dns_txt');--> statement-breakpoint
CREATE TYPE "public"."evidence_strength" AS ENUM('proven', 'strong', 'weak');--> statement-breakpoint
CREATE TYPE "public"."fraud_case_source" AS ENUM('user', 'system');--> statement-breakpoint
CREATE TYPE "public"."fraud_case_status" AS ENUM('reported', 'under_review', 'awaiting_response', 'decided', 'appealed', 'closed');--> statement-breakpoint
CREATE TYPE "public"."fraud_target_type" AS ENUM('candidate', 'staff', 'organization', 'domain');--> statement-breakpoint
CREATE TYPE "public"."membership_role" AS ENUM('owner', 'admin', 'member');--> statement-breakpoint
CREATE TYPE "public"."membership_status" AS ENUM('pending', 'active', 'rejected', 'removed');--> statement-breakpoint
CREATE TYPE "public"."offer_batch_status" AS ENUM('scheduled', 'sent', 'undone');--> statement-breakpoint
CREATE TYPE "public"."offer_source" AS ENUM('issued', 'uploaded');--> statement-breakpoint
CREATE TYPE "public"."offer_status" AS ENUM('Offered', 'Accepted', 'Declined', 'Withdrawn', 'Joined');--> statement-breakpoint
CREATE TYPE "public"."org_change_field" AS ENUM('legal_name', 'registration_id', 'primary_domain', 'extra_domain');--> statement-breakpoint
CREATE TYPE "public"."org_change_status" AS ENUM('pending', 'needs_info', 'approved', 'rejected', 'cancelled');--> statement-breakpoint
CREATE TYPE "public"."org_claim_kind" AS ENUM('new_org', 'takeover');--> statement-breakpoint
CREATE TYPE "public"."org_claim_status" AS ENUM('pending', 'submitted', 'needs_info', 'approved', 'rejected', 'expired');--> statement-breakpoint
CREATE TYPE "public"."org_status" AS ENUM('pending', 'needs_info', 'verified', 'rejected', 'suspended');--> statement-breakpoint
CREATE TYPE "public"."org_type" AS ENUM('company', 'agency', 'institution');--> statement-breakpoint
CREATE TYPE "public"."registration_kind" AS ENUM('cin', 'llpin', 'gstin');--> statement-breakpoint
CREATE TYPE "public"."sanction_level" AS ENUM('freeze', 'warning', 'suspension', 'blacklist');--> statement-breakpoint
CREATE TYPE "public"."sanction_subject_type" AS ENUM('user', 'organization', 'domain');--> statement-breakpoint
CREATE TYPE "public"."user_email_kind" AS ENUM('primary', 'personal', 'work', 'college');--> statement-breakpoint
CREATE TYPE "public"."user_kind" AS ENUM('candidate', 'staff', 'platform_admin');--> statement-breakpoint
CREATE TYPE "public"."verification_request_status" AS ENUM('open', 'confirmed', 'rejected');--> statement-breakpoint
CREATE TYPE "public"."verification_status" AS ENUM('Verified', 'Pending Verification', 'Rejected', 'Expired');--> statement-breakpoint
CREATE SEQUENCE "public"."offer_code_seq" INCREMENT BY 1 MINVALUE 1 MAXVALUE 9223372036854775807 START WITH 1 CACHE 1;--> statement-breakpoint
CREATE TABLE "account" (
	"id" text PRIMARY KEY NOT NULL,
	"account_id" text NOT NULL,
	"provider_id" text NOT NULL,
	"user_id" text NOT NULL,
	"access_token" text,
	"refresh_token" text,
	"id_token" text,
	"access_token_expires_at" timestamp with time zone,
	"refresh_token_expires_at" timestamp with time zone,
	"scope" text,
	"password" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "ai_cache" (
	"key" text PRIMARY KEY NOT NULL,
	"value" jsonb NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "audit_entry" (
	"seq" bigserial PRIMARY KEY NOT NULL,
	"at" timestamp with time zone DEFAULT now() NOT NULL,
	"actor_user_id" text,
	"actor_role" text NOT NULL,
	"action" text NOT NULL,
	"entity_type" text NOT NULL,
	"entity_id" text NOT NULL,
	"payload" jsonb NOT NULL,
	"prev_hash" text NOT NULL,
	"hash" text NOT NULL
);
--> statement-breakpoint
CREATE TABLE "case_evidence" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"case_id" uuid NOT NULL,
	"document_id" uuid,
	"note" text NOT NULL,
	"strength" "evidence_strength" NOT NULL,
	"added_by" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "consent_grant" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"consent_request_id" uuid NOT NULL,
	"offer_id" uuid NOT NULL,
	"fields" text[] NOT NULL,
	"expires_at" timestamp with time zone NOT NULL,
	"revoked_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "consent_request" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"requester_membership_id" uuid NOT NULL,
	"requester_org_id" uuid NOT NULL,
	"candidate_email" text NOT NULL,
	"candidate_user_id" text,
	"requested_fields" text[] NOT NULL,
	"purpose" text NOT NULL,
	"status" "consent_request_status" DEFAULT 'pending' NOT NULL,
	"expires_at" timestamp with time zone NOT NULL,
	"decided_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "data_access_log" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"viewer_user_id" text NOT NULL,
	"viewer_org_id" uuid NOT NULL,
	"candidate_user_id" text NOT NULL,
	"offer_id" uuid NOT NULL,
	"fields" text[] NOT NULL,
	"via" "access_via" NOT NULL,
	"at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "dispute" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"offer_id" uuid NOT NULL,
	"raised_by_user_id" text NOT NULL,
	"kind" "dispute_kind" NOT NULL,
	"text" text NOT NULL,
	"evidence_document_id" uuid,
	"status" "dispute_status" DEFAULT 'open' NOT NULL,
	"resolved_by" text,
	"resolution" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "document" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"owner_user_id" text,
	"org_id" uuid,
	"kind" "document_kind" NOT NULL,
	"mime" text NOT NULL,
	"size_bytes" integer NOT NULL,
	"sha256" text NOT NULL,
	"ciphertext" "bytea" NOT NULL,
	"iv" "bytea" NOT NULL,
	"auth_tag" "bytea" NOT NULL,
	"deleted_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "fraud_case" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"source" "fraud_case_source" NOT NULL,
	"reported_by_user_id" text,
	"target_type" "fraud_target_type" NOT NULL,
	"target_user_id" text,
	"target_org_id" uuid,
	"target_domain" text,
	"offer_id" uuid,
	"description" text NOT NULL,
	"status" "fraud_case_status" DEFAULT 'reported' NOT NULL,
	"self_reported" boolean DEFAULT false NOT NULL,
	"company_response" "company_response",
	"target_response" text,
	"response_due_at" timestamp with time zone,
	"decision" "case_decision",
	"decision_reason" text,
	"decided_by" text,
	"decided_at" timestamp with time zone,
	"fraud_period_start" timestamp with time zone,
	"fraud_period_end" timestamp with time zone,
	"appeal_text" text,
	"appeal_filed_at" timestamp with time zone,
	"appeal_decision" "appeal_decision",
	"appeal_decided_by" text,
	"appeal_decided_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "membership" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"org_id" uuid NOT NULL,
	"user_id" text NOT NULL,
	"role" "membership_role" DEFAULT 'member' NOT NULL,
	"permissions" text[] DEFAULT '{}'::text[] NOT NULL,
	"status" "membership_status" DEFAULT 'pending' NOT NULL,
	"invited_by" text,
	"approved_by" text,
	"ended_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "notification" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"user_id" text NOT NULL,
	"type" text NOT NULL,
	"title" text NOT NULL,
	"body" text NOT NULL,
	"href" text NOT NULL,
	"read_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "offer" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"code" text NOT NULL,
	"verify_token" text NOT NULL,
	"source" "offer_source" NOT NULL,
	"org_id" uuid,
	"issuer_domain" text NOT NULL,
	"issuer_name_at_issue" text NOT NULL,
	"batch_id" uuid,
	"issued_by_membership_id" uuid,
	"candidate_user_id" text,
	"candidate_email" text,
	"candidate_name" text,
	"role" text NOT NULL,
	"location" text,
	"annual_ctc" integer NOT NULL,
	"annual_fixed" integer NOT NULL,
	"annual_variable" integer,
	"offer_date" date NOT NULL,
	"joining_date" date,
	"expires_on" date,
	"offer_status" "offer_status" DEFAULT 'Offered' NOT NULL,
	"verification_status" "verification_status" NOT NULL,
	"status_reason" text,
	"joined_confirmed_at" timestamp with time zone,
	"candidate_flag" "candidate_flag",
	"signature" text,
	"signed_payload_version" integer,
	"letter_document_id" uuid,
	"letter_sha256" text,
	"send_after" timestamp with time zone,
	"sent_at" timestamp with time zone,
	"deleted_at" timestamp with time zone,
	"fingerprint" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "offer_code_unique" UNIQUE("code"),
	CONSTRAINT "offer_verify_token_unique" UNIQUE("verify_token")
);
--> statement-breakpoint
CREATE TABLE "offer_batch" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"org_id" uuid NOT NULL,
	"created_by" uuid NOT NULL,
	"row_count" integer NOT NULL,
	"status" "offer_batch_status" DEFAULT 'scheduled' NOT NULL,
	"send_after" timestamp with time zone NOT NULL,
	"sent_at" timestamp with time zone,
	"qstash_message_id" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "org_change_request" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"org_id" uuid NOT NULL,
	"field" "org_change_field" NOT NULL,
	"old_value" text NOT NULL,
	"new_value" text NOT NULL,
	"reason" text NOT NULL,
	"proof_document_id" uuid NOT NULL,
	"status" "org_change_status" DEFAULT 'pending' NOT NULL,
	"requested_by" text NOT NULL,
	"reviewer_id" text,
	"decision_reason" text,
	"decided_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "org_claim" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"kind" "org_claim_kind" NOT NULL,
	"domain" text NOT NULL,
	"org_id" uuid NOT NULL,
	"claimant_user_id" text NOT NULL,
	"status" "org_claim_status" DEFAULT 'pending' NOT NULL,
	"dns_token" text NOT NULL,
	"authorization_document_id" uuid,
	"registration_document_id" uuid,
	"reviewer_id" text,
	"decision_reason" text,
	"expires_at" timestamp with time zone NOT NULL,
	"decided_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "org_domain" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"org_id" uuid NOT NULL,
	"domain" text NOT NULL,
	"verified_via" "domain_verified_via" NOT NULL,
	"verified_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "org_domain_domain_unique" UNIQUE("domain")
);
--> statement-breakpoint
CREATE TABLE "organization" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"type" "org_type" NOT NULL,
	"display_name" text NOT NULL,
	"legal_name" text,
	"registration_id" text,
	"registration_kind" "registration_kind",
	"website" text,
	"address" text,
	"phone" text,
	"description" text,
	"logo_document_id" uuid,
	"primary_domain" text NOT NULL,
	"status" "org_status" DEFAULT 'pending' NOT NULL,
	"verified_at" timestamp with time zone,
	"dns_verified_at" timestamp with time zone,
	"undo_window_minutes" integer DEFAULT 10 NOT NULL,
	"is_demo" boolean DEFAULT false NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "organization_primary_domain_unique" UNIQUE("primary_domain"),
	CONSTRAINT "organization_undo_window_check" CHECK ("organization"."undo_window_minutes" >= 5 AND "organization"."undo_window_minutes" <= 60)
);
--> statement-breakpoint
CREATE TABLE "sanction" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"subject_type" "sanction_subject_type" NOT NULL,
	"user_id" text,
	"org_id" uuid,
	"domain" text,
	"phone_hash" text,
	"level" "sanction_level" NOT NULL,
	"starts_at" timestamp with time zone DEFAULT now() NOT NULL,
	"ends_at" timestamp with time zone,
	"review_at" timestamp with time zone,
	"case_id" uuid NOT NULL,
	"lifted_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "session" (
	"id" text PRIMARY KEY NOT NULL,
	"expires_at" timestamp with time zone NOT NULL,
	"token" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	"ip_address" text,
	"user_agent" text,
	"user_id" text NOT NULL,
	CONSTRAINT "session_token_unique" UNIQUE("token")
);
--> statement-breakpoint
CREATE TABLE "share_link" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"offer_id" uuid NOT NULL,
	"candidate_user_id" text NOT NULL,
	"token_hash" text NOT NULL,
	"fields" text[] NOT NULL,
	"expires_at" timestamp with time zone NOT NULL,
	"revoked_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "share_link_token_hash_unique" UNIQUE("token_hash")
);
--> statement-breakpoint
CREATE TABLE "submission" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"offer_id" uuid NOT NULL,
	"uploader_user_id" text NOT NULL,
	"document_id" uuid NOT NULL,
	"file_sha256" text NOT NULL,
	"extracted" jsonb NOT NULL,
	"corrected" jsonb,
	"checks" jsonb NOT NULL,
	"field_results" jsonb NOT NULL,
	"explanation" jsonb,
	"matched_offer_id" uuid,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "user" (
	"id" text PRIMARY KEY NOT NULL,
	"name" text NOT NULL,
	"email" text NOT NULL,
	"email_verified" boolean DEFAULT false NOT NULL,
	"image" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	"kind" "user_kind" DEFAULT 'candidate' NOT NULL,
	"phone" text DEFAULT '' NOT NULL,
	"phone_hash" text DEFAULT '' NOT NULL,
	"designation" text,
	"is_demo" boolean DEFAULT false NOT NULL,
	"deletion_scheduled_at" timestamp with time zone,
	"deleted_at" timestamp with time zone,
	CONSTRAINT "user_email_unique" UNIQUE("email")
);
--> statement-breakpoint
CREATE TABLE "user_email" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"user_id" text NOT NULL,
	"email" text NOT NULL,
	"kind" "user_email_kind" NOT NULL,
	"verified_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "user_email_email_unique" UNIQUE("email")
);
--> statement-breakpoint
CREATE TABLE "verification" (
	"id" text PRIMARY KEY NOT NULL,
	"identifier" text NOT NULL,
	"value" text NOT NULL,
	"expires_at" timestamp with time zone NOT NULL,
	"created_at" timestamp with time zone DEFAULT now(),
	"updated_at" timestamp with time zone DEFAULT now()
);
--> statement-breakpoint
CREATE TABLE "verification_request" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"offer_id" uuid NOT NULL,
	"submission_id" uuid NOT NULL,
	"domain" text NOT NULL,
	"org_id" uuid,
	"status" "verification_request_status" DEFAULT 'open' NOT NULL,
	"reminder_count" integer DEFAULT 0 NOT NULL,
	"last_reminded_at" timestamp with time zone,
	"decided_by" uuid,
	"decision_reason" text,
	"invited_hr_email" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "account" ADD CONSTRAINT "account_user_id_user_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."user"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "audit_entry" ADD CONSTRAINT "audit_entry_actor_user_id_user_id_fk" FOREIGN KEY ("actor_user_id") REFERENCES "public"."user"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "case_evidence" ADD CONSTRAINT "case_evidence_case_id_fraud_case_id_fk" FOREIGN KEY ("case_id") REFERENCES "public"."fraud_case"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "case_evidence" ADD CONSTRAINT "case_evidence_document_id_document_id_fk" FOREIGN KEY ("document_id") REFERENCES "public"."document"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "case_evidence" ADD CONSTRAINT "case_evidence_added_by_user_id_fk" FOREIGN KEY ("added_by") REFERENCES "public"."user"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "consent_grant" ADD CONSTRAINT "consent_grant_consent_request_id_consent_request_id_fk" FOREIGN KEY ("consent_request_id") REFERENCES "public"."consent_request"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "consent_grant" ADD CONSTRAINT "consent_grant_offer_id_offer_id_fk" FOREIGN KEY ("offer_id") REFERENCES "public"."offer"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "consent_request" ADD CONSTRAINT "consent_request_requester_membership_id_membership_id_fk" FOREIGN KEY ("requester_membership_id") REFERENCES "public"."membership"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "consent_request" ADD CONSTRAINT "consent_request_requester_org_id_organization_id_fk" FOREIGN KEY ("requester_org_id") REFERENCES "public"."organization"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "consent_request" ADD CONSTRAINT "consent_request_candidate_user_id_user_id_fk" FOREIGN KEY ("candidate_user_id") REFERENCES "public"."user"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "data_access_log" ADD CONSTRAINT "data_access_log_viewer_user_id_user_id_fk" FOREIGN KEY ("viewer_user_id") REFERENCES "public"."user"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "data_access_log" ADD CONSTRAINT "data_access_log_viewer_org_id_organization_id_fk" FOREIGN KEY ("viewer_org_id") REFERENCES "public"."organization"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "data_access_log" ADD CONSTRAINT "data_access_log_candidate_user_id_user_id_fk" FOREIGN KEY ("candidate_user_id") REFERENCES "public"."user"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "data_access_log" ADD CONSTRAINT "data_access_log_offer_id_offer_id_fk" FOREIGN KEY ("offer_id") REFERENCES "public"."offer"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "dispute" ADD CONSTRAINT "dispute_offer_id_offer_id_fk" FOREIGN KEY ("offer_id") REFERENCES "public"."offer"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "dispute" ADD CONSTRAINT "dispute_raised_by_user_id_user_id_fk" FOREIGN KEY ("raised_by_user_id") REFERENCES "public"."user"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "dispute" ADD CONSTRAINT "dispute_evidence_document_id_document_id_fk" FOREIGN KEY ("evidence_document_id") REFERENCES "public"."document"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "dispute" ADD CONSTRAINT "dispute_resolved_by_user_id_fk" FOREIGN KEY ("resolved_by") REFERENCES "public"."user"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "document" ADD CONSTRAINT "document_owner_user_id_user_id_fk" FOREIGN KEY ("owner_user_id") REFERENCES "public"."user"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "fraud_case" ADD CONSTRAINT "fraud_case_reported_by_user_id_user_id_fk" FOREIGN KEY ("reported_by_user_id") REFERENCES "public"."user"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "fraud_case" ADD CONSTRAINT "fraud_case_target_user_id_user_id_fk" FOREIGN KEY ("target_user_id") REFERENCES "public"."user"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "fraud_case" ADD CONSTRAINT "fraud_case_target_org_id_organization_id_fk" FOREIGN KEY ("target_org_id") REFERENCES "public"."organization"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "fraud_case" ADD CONSTRAINT "fraud_case_offer_id_offer_id_fk" FOREIGN KEY ("offer_id") REFERENCES "public"."offer"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "fraud_case" ADD CONSTRAINT "fraud_case_decided_by_user_id_fk" FOREIGN KEY ("decided_by") REFERENCES "public"."user"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "fraud_case" ADD CONSTRAINT "fraud_case_appeal_decided_by_user_id_fk" FOREIGN KEY ("appeal_decided_by") REFERENCES "public"."user"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "membership" ADD CONSTRAINT "membership_org_id_organization_id_fk" FOREIGN KEY ("org_id") REFERENCES "public"."organization"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "membership" ADD CONSTRAINT "membership_user_id_user_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."user"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "membership" ADD CONSTRAINT "membership_invited_by_user_id_fk" FOREIGN KEY ("invited_by") REFERENCES "public"."user"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "membership" ADD CONSTRAINT "membership_approved_by_user_id_fk" FOREIGN KEY ("approved_by") REFERENCES "public"."user"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "notification" ADD CONSTRAINT "notification_user_id_user_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."user"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "offer" ADD CONSTRAINT "offer_org_id_organization_id_fk" FOREIGN KEY ("org_id") REFERENCES "public"."organization"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "offer" ADD CONSTRAINT "offer_batch_id_offer_batch_id_fk" FOREIGN KEY ("batch_id") REFERENCES "public"."offer_batch"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "offer" ADD CONSTRAINT "offer_issued_by_membership_id_membership_id_fk" FOREIGN KEY ("issued_by_membership_id") REFERENCES "public"."membership"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "offer" ADD CONSTRAINT "offer_candidate_user_id_user_id_fk" FOREIGN KEY ("candidate_user_id") REFERENCES "public"."user"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "offer" ADD CONSTRAINT "offer_letter_document_id_document_id_fk" FOREIGN KEY ("letter_document_id") REFERENCES "public"."document"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "offer_batch" ADD CONSTRAINT "offer_batch_org_id_organization_id_fk" FOREIGN KEY ("org_id") REFERENCES "public"."organization"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "offer_batch" ADD CONSTRAINT "offer_batch_created_by_membership_id_fk" FOREIGN KEY ("created_by") REFERENCES "public"."membership"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "org_change_request" ADD CONSTRAINT "org_change_request_org_id_organization_id_fk" FOREIGN KEY ("org_id") REFERENCES "public"."organization"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "org_change_request" ADD CONSTRAINT "org_change_request_proof_document_id_document_id_fk" FOREIGN KEY ("proof_document_id") REFERENCES "public"."document"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "org_change_request" ADD CONSTRAINT "org_change_request_requested_by_user_id_fk" FOREIGN KEY ("requested_by") REFERENCES "public"."user"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "org_change_request" ADD CONSTRAINT "org_change_request_reviewer_id_user_id_fk" FOREIGN KEY ("reviewer_id") REFERENCES "public"."user"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "org_claim" ADD CONSTRAINT "org_claim_org_id_organization_id_fk" FOREIGN KEY ("org_id") REFERENCES "public"."organization"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "org_claim" ADD CONSTRAINT "org_claim_claimant_user_id_user_id_fk" FOREIGN KEY ("claimant_user_id") REFERENCES "public"."user"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "org_claim" ADD CONSTRAINT "org_claim_authorization_document_id_document_id_fk" FOREIGN KEY ("authorization_document_id") REFERENCES "public"."document"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "org_claim" ADD CONSTRAINT "org_claim_registration_document_id_document_id_fk" FOREIGN KEY ("registration_document_id") REFERENCES "public"."document"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "org_claim" ADD CONSTRAINT "org_claim_reviewer_id_user_id_fk" FOREIGN KEY ("reviewer_id") REFERENCES "public"."user"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "org_domain" ADD CONSTRAINT "org_domain_org_id_organization_id_fk" FOREIGN KEY ("org_id") REFERENCES "public"."organization"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "organization" ADD CONSTRAINT "organization_logo_document_id_document_id_fk" FOREIGN KEY ("logo_document_id") REFERENCES "public"."document"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "sanction" ADD CONSTRAINT "sanction_user_id_user_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."user"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "sanction" ADD CONSTRAINT "sanction_org_id_organization_id_fk" FOREIGN KEY ("org_id") REFERENCES "public"."organization"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "sanction" ADD CONSTRAINT "sanction_case_id_fraud_case_id_fk" FOREIGN KEY ("case_id") REFERENCES "public"."fraud_case"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "session" ADD CONSTRAINT "session_user_id_user_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."user"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "share_link" ADD CONSTRAINT "share_link_offer_id_offer_id_fk" FOREIGN KEY ("offer_id") REFERENCES "public"."offer"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "share_link" ADD CONSTRAINT "share_link_candidate_user_id_user_id_fk" FOREIGN KEY ("candidate_user_id") REFERENCES "public"."user"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "submission" ADD CONSTRAINT "submission_offer_id_offer_id_fk" FOREIGN KEY ("offer_id") REFERENCES "public"."offer"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "submission" ADD CONSTRAINT "submission_uploader_user_id_user_id_fk" FOREIGN KEY ("uploader_user_id") REFERENCES "public"."user"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "submission" ADD CONSTRAINT "submission_document_id_document_id_fk" FOREIGN KEY ("document_id") REFERENCES "public"."document"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "submission" ADD CONSTRAINT "submission_matched_offer_id_offer_id_fk" FOREIGN KEY ("matched_offer_id") REFERENCES "public"."offer"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "user_email" ADD CONSTRAINT "user_email_user_id_user_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."user"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "verification_request" ADD CONSTRAINT "verification_request_offer_id_offer_id_fk" FOREIGN KEY ("offer_id") REFERENCES "public"."offer"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "verification_request" ADD CONSTRAINT "verification_request_submission_id_submission_id_fk" FOREIGN KEY ("submission_id") REFERENCES "public"."submission"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "verification_request" ADD CONSTRAINT "verification_request_org_id_organization_id_fk" FOREIGN KEY ("org_id") REFERENCES "public"."organization"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "verification_request" ADD CONSTRAINT "verification_request_decided_by_membership_id_fk" FOREIGN KEY ("decided_by") REFERENCES "public"."membership"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "data_access_log_candidate_at_idx" ON "data_access_log" USING btree ("candidate_user_id","at" desc);--> statement-breakpoint
CREATE INDEX "document_sha256_idx" ON "document" USING btree ("sha256");--> statement-breakpoint
CREATE UNIQUE INDEX "membership_one_active_per_user_idx" ON "membership" USING btree ("user_id") WHERE "membership"."status" = 'active';--> statement-breakpoint
CREATE INDEX "notification_user_read_created_idx" ON "notification" USING btree ("user_id","read_at","created_at" desc);--> statement-breakpoint
CREATE INDEX "offer_candidate_user_id_idx" ON "offer" USING btree ("candidate_user_id");--> statement-breakpoint
CREATE INDEX "offer_candidate_email_idx" ON "offer" USING btree ("candidate_email");--> statement-breakpoint
CREATE INDEX "offer_org_id_offer_status_idx" ON "offer" USING btree ("org_id","offer_status");--> statement-breakpoint
CREATE INDEX "offer_org_id_role_idx" ON "offer" USING btree ("org_id","role");--> statement-breakpoint
CREATE INDEX "offer_fingerprint_idx" ON "offer" USING btree ("fingerprint");--> statement-breakpoint
CREATE INDEX "offer_letter_sha256_idx" ON "offer" USING btree ("letter_sha256");--> statement-breakpoint
CREATE INDEX "offer_verification_status_expires_on_idx" ON "offer" USING btree ("verification_status","expires_on");--> statement-breakpoint
CREATE INDEX "org_claim_domain_status_idx" ON "org_claim" USING btree ("domain","status");--> statement-breakpoint
CREATE INDEX "sanction_phone_hash_idx" ON "sanction" USING btree ("phone_hash");--> statement-breakpoint
CREATE INDEX "sanction_org_id_idx" ON "sanction" USING btree ("org_id");--> statement-breakpoint
CREATE INDEX "sanction_domain_idx" ON "sanction" USING btree ("domain");--> statement-breakpoint
CREATE INDEX "sanction_user_id_idx" ON "sanction" USING btree ("user_id");--> statement-breakpoint
CREATE INDEX "submission_file_sha256_idx" ON "submission" USING btree ("file_sha256");--> statement-breakpoint
CREATE INDEX "submission_uploader_user_id_idx" ON "submission" USING btree ("uploader_user_id");--> statement-breakpoint
CREATE INDEX "user_phone_hash_idx" ON "user" USING btree ("phone_hash");--> statement-breakpoint
CREATE INDEX "user_email_user_id_idx" ON "user_email" USING btree ("user_id");--> statement-breakpoint
CREATE INDEX "verification_request_domain_status_idx" ON "verification_request" USING btree ("domain","status");--> statement-breakpoint
CREATE INDEX "verification_request_org_id_status_idx" ON "verification_request" USING btree ("org_id","status");