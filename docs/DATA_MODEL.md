# Data model (Postgres via Drizzle)

Better Auth creates its own tables (`user`, `session`, `account`, `verification`). Extend `user`
through Better Auth's additional fields. Everything else below is ours.

Conventions: `id` is uuid (default random) unless noted. Timestamps are `timestamptz` in UTC.
Money is integer rupees (annual). Enums are Postgres enums. Soft delete with `deleted_at` only
where stated.

## Users and emails

### user (Better Auth, extra fields)
- `kind` enum `candidate | staff | platform_admin`
- `phone` text (E.164), `phone_hash` text (HMAC-SHA256 with pepper), index on `phone_hash`
- `designation` text null (staff)
- `is_demo` boolean default false
- `deletion_scheduled_at` timestamptz null, `deleted_at` timestamptz null

### user_email
- `user_id` fk, `email` text unique (lowercased), `kind` enum `primary | personal | work | college`
- `verified_at` timestamptz null (only verified rows link offers)
- index `(user_id)`

## Organizations

### organization
- `type` enum `company | agency | institution`
- `display_name`, `legal_name`, `registration_id` (CIN, LLPIN or GSTIN), `registration_kind` enum
  `cin | llpin | gstin`, `website`, `address`, `phone`, `description`, `logo_document_id` null
- `primary_domain` text unique
- `status` enum `pending | needs_info | verified | rejected | suspended`
- `verified_at`, `dns_verified_at` null
- `undo_window_minutes` int default 10, check between 5 and 60
- `is_demo` boolean

### org_domain
- `org_id` fk, `domain` text unique, `verified_via` enum `admin_review | dns_txt`, `verified_at`

### org_claim
- `kind` enum `new_org | takeover`, `domain`, `org_id` fk, `claimant_user_id` fk
- `status` enum `pending | submitted | needs_info | approved | rejected | expired`
- `dns_token` text, `authorization_document_id` null, `registration_document_id` null
- `reviewer_id` null, `decision_reason` null, `expires_at`, `decided_at`
- index `(domain, status)`

### membership
- `org_id` fk, `user_id` fk, `role` enum `owner | admin | member`
- `permissions` text[] (values from SPEC 3.3)
- `status` enum `pending | active | rejected | removed`
- `invited_by` null, `approved_by` null, `ended_at` null
- partial unique index: one `active` membership per `user_id`

### org_change_request
- `org_id`, `field` enum `legal_name | registration_id | primary_domain | extra_domain`
- `old_value`, `new_value`, `reason`, `proof_document_id`
- `status` enum `pending | needs_info | approved | rejected | cancelled`
- `requested_by`, `reviewer_id`, `decision_reason`, `decided_at`

## Documents

### document
- `owner_user_id` null, `org_id` null
- `kind` enum `offer_letter | issued_letter | authorization | registration | change_proof | evidence | logo`
- `mime` text, `size_bytes` int, `sha256` text (of plaintext), index on `sha256`
- `ciphertext` bytea, `iv` bytea, `auth_tag` bytea (AES-256-GCM)
- `deleted_at` null

## Offers

### offer_batch
- `org_id`, `created_by` (membership id), `row_count`
- `status` enum `scheduled | sent | undone`, `send_after`, `sent_at`, `qstash_message_id` null

### offer
- `code` text unique (`OP-2026-000042`, from a sequence)
- `verify_token` text unique (random, 22 chars)
- `source` enum `issued | uploaded`
- `org_id` null (issuer org when known), `issuer_domain` text, `issuer_name_at_issue` text
- `batch_id` null, `issued_by_membership_id` null
- `candidate_user_id` null, `candidate_email` text null, `candidate_name` text null
- `role`, `location` null
- `annual_ctc`, `annual_fixed`, `annual_variable` int null
- `offer_date`, `joining_date`, `expires_on` date null
- `offer_status` enum `Offered | Accepted | Declined | Withdrawn | Joined`
- `verification_status` enum `Verified | Pending Verification | Rejected | Expired`
- `status_reason` text null (for example "Issued in error", "Issuer suspended")
- `joined_confirmed_at` null, `candidate_flag` enum null `not_me | details_wrong`
- `signature` text null, `signed_payload_version` int null, `letter_document_id` null,
  `letter_sha256` null
- `send_after` timestamptz null, `sent_at` null, `deleted_at` null
- `fingerprint` text (normalized candidate name + domain + role + CTC + offer date, SHA-256)
- indexes: `(candidate_user_id)`, `(candidate_email)`, `(org_id, offer_status)`,
  `(org_id, role)`, `(fingerprint)`, `(letter_sha256)`, `(verification_status, expires_on)`

### submission
- `offer_id` fk (the offer record this upload created or matched), `uploader_user_id`
- `document_id`, `file_sha256`
- `extracted` jsonb (raw Gemini output after zod), `corrected` jsonb null (candidate edits)
- `checks` jsonb (array of `{ code, strength, passed, detail, evidenceIds }`)
- `field_results` jsonb (per field `verified | mismatch | unverified`)
- `explanation` jsonb null (Gemini explanation output)
- `matched_offer_id` null (issued offer it matched)
- index `(file_sha256)`, `(uploader_user_id)`

### verification_request
- `offer_id`, `submission_id`, `domain`, `org_id` null (filled when the org exists and is verified)
- `status` enum `open | confirmed | rejected`, `reminder_count` int, `last_reminded_at`
- `decided_by` (membership id) null, `decision_reason` null, `invited_hr_email` null
- index `(domain, status)`, `(org_id, status)`

### dispute
- `offer_id`, `raised_by_user_id`, `kind` enum `not_me | details_wrong | withdrawal | rejection | joined`
- `text`, `evidence_document_id` null
- `status` enum `open | resolved_for_raiser | resolved_against_raiser`, `resolved_by`, `resolution`

## Consent

### consent_request
- `requester_membership_id`, `requester_org_id`, `candidate_email`, `candidate_user_id` null
- `requested_fields` text[], `purpose`
- `status` enum `pending | approved | declined | revoked | expired`
- `expires_at`, `decided_at`

### consent_grant
- `consent_request_id`, `offer_id`, `fields` text[], `expires_at`, `revoked_at` null

### share_link
- `offer_id`, `candidate_user_id`, `token_hash` unique, `fields` text[], `expires_at`, `revoked_at`

### data_access_log
- `viewer_user_id`, `viewer_org_id`, `candidate_user_id`, `offer_id`, `fields` text[]
- `via` enum `consent | share_link`, `at`
- index `(candidate_user_id, at desc)`

## Fraud and sanctions

### fraud_case
- `source` enum `user | system`, `reported_by_user_id` null
- `target_type` enum `candidate | staff | organization | domain`
- `target_user_id` null, `target_org_id` null, `target_domain` null, `offer_id` null
- `description`
- `status` enum `reported | under_review | awaiting_response | decided | appealed | closed`
- `self_reported` boolean (reported by the target's own org admin)
- `company_response` enum null `acted_alone | authorized`, `target_response` text null
- `response_due_at`, `decision` enum null `dismissed | warning | suspension | blacklist`
- `decision_reason`, `decided_by`, `decided_at`, `fraud_period_start`, `fraud_period_end` null
- `appeal_text`, `appeal_filed_at`, `appeal_decision` enum null `upheld | reinstated`,
  `appeal_decided_by`, `appeal_decided_at`

### case_evidence
- `case_id`, `document_id` null, `note`, `strength` enum `proven | strong | weak`, `added_by`

### sanction
- `subject_type` enum `user | organization | domain`
- `user_id` null, `org_id` null, `domain` null, `phone_hash` null
- `level` enum `freeze | warning | suspension | blacklist`
- `starts_at`, `ends_at` null, `review_at` null, `case_id`, `lifted_at` null
- index `(phone_hash)`, `(org_id)`, `(domain)`, `(user_id)`

## Audit chain

### audit_entry
- `seq` bigserial unique, `at`, `actor_user_id` null (system), `actor_role` text
- `action` text (for example `offer.issued`, `offer.status_changed`, `consent.granted`,
  `case.decided`, `org.field_changed`)
- `entity_type`, `entity_id`
- `payload` jsonb with IDs and enum values only. Never names, emails, salaries or free text.
- `prev_hash` text, `hash` text
- hash = SHA-256 of `prev_hash + canonical JSON of (seq, at, actor_user_id, actor_role, action,
  entity_type, entity_id, payload)`. First entry uses 64 zeros as `prev_hash`.
- Appends run inside a transaction that first takes `pg_advisory_xact_lock(<fixed key>)`, reads the
  last hash, then inserts. This keeps the chain linear under concurrency.
- `verifyAuditChain(entries)` in `src/lib/crypto/audit-chain.ts` returns the first broken `seq` or
  ok. Admin page runs it in pages of 1000.

## Other

### notification
- `user_id`, `type`, `title`, `body`, `href`, `read_at` null, `created_at`
- index `(user_id, read_at, created_at desc)`

### ai_cache
- `key` text primary key (SHA-256 of model + prompt version + input), `value` jsonb, `created_at`

## Retention

Account deletion (SPEC 13) anonymizes `offer` rows (null `candidate_user_id`, `candidate_email`,
`candidate_name`), deletes documents and `user_email` rows, and replaces the user name. Audit rows
stay untouched because they hold IDs only.
