# PROGRESS.md

## Step 1: skeleton deployed
- **Status:** Committed (`9254928`)
- **Files changed:**
  - `package.json`, `package-lock.json` (installed stack dependencies & devDependencies, added `typecheck`, `lint`, `test`, `test:e2e`, `db:generate`, `db:migrate`, `db:seed` scripts)
  - `next.config.ts` (added security headers: CSP, HSTS, X-Content-Type-Options, X-Frame-Options DENY, Referrer-Policy, Permissions-Policy)
  - `vitest.config.mts` (Vitest config with `@/` alias and `server-only` empty stub)
  - `lib/constants.ts` (all tunable constants from `SPEC.md` section 15)
  - `lib/env.ts`, `lib/env.test.ts` (zod-validated server-only env with fail-fast in production and unit tests)
  - `app/globals.css`, `app/layout.tsx` (DESIGN.md color tokens, IBM Plex Sans & IBM Plex Mono fonts, `lang="en"`, skip link, focus rings, `prefers-reduced-motion`)
  - `app/page.tsx` (landing shell with header nav and "Check an offer letter" form)
  - `app/api/health/route.ts` (DB `SELECT 1` + 10-minute cached Gemini ping returning `{ db, ai }`)
  - `components/.gitkeep`, `server/db/.gitkeep`, `server/actions/.gitkeep`, `server/queries/.gitkeep`, `tests/e2e/.gitkeep`
  - `docs/DECISIONS.md`, `docs/PROGRESS.md`
- **Decisions added:**
  - `vitest.config.mts` aliases `server-only` to `server-only/empty.js` for unit tests.
  - `/api/health` caches passing Gemini pings for 10 minutes; errors are not cached.
- **Manual checks for Shawaiz:**
  - Deploy to Vercel and verify the live URL shows the landing shell and `GET /api/health` returns `{ "db": "ok", "ai": "ok" }`.

## Step 2: database and audit chain
- **Status:** Committed (`ba2f7ae`)

## Steps 3 & 4: auth, accounts, permissions, and organizations
- **Status:** Committed (`6b7199c`)

## Steps 5–8: signing/verify, issuing offers, AI extraction/checks, consent & sharing
- **Status:** Committed (`e4d177f`)

## Steps 10–15: fraud/sanctions, insights/audit, cron/deletion, demo seed & E2E
- **Status:** Complete (ready for final commit & push)
- **Files changed:**
  - Step 10: `lib/fraud/evidence-rule.ts`, `lib/ai/case-fact-check.ts`, `lib/fraud/evidence-rule.test.ts`, `server/ai/case-assistant.ts`, `server/actions/fraud.ts`, `components/fraud/ReportFraudForm.tsx`, `components/admin/AdminCaseDecisionForm.tsx`, `app/report/page.tsx`, `app/cases/[id]/page.tsx`, `app/admin/cases/[id]/page.tsx`
  - Step 11: `lib/insights/k-anonymity.ts` (+ `.test.ts`), `server/queries/insights.ts`, `components/admin/AdminTrendsChart.tsx`, `app/admin/audit/page.tsx`, `app/admin/page.tsx`, `app/insights/page.tsx`, `app/coordinator/page.tsx`
  - Step 12: `server/deletion/execute-deletion.ts` (+ `.test.ts`), `server/actions/deletion.ts`, `server/cron/daily.ts`, `app/api/cron/daily/route.ts`, `app/notifications/page.tsx`, `app/settings/page.tsx`
  - Steps 14–15: `scripts/seed-demo.ts`, `public/demo-letters/*.pdf`, `tests/e2e/main-flow.spec.ts`, `app/login/page.tsx`, `app/page.tsx`, `components/AppHeader.tsx`, `README.md`, `docs/PROGRESS.md`
- **Files changed:**
  - Step 5: `lib/crypto/offer-signature.ts` (+ `.test.ts`), `lib/print/build-print-paths.ts` (+ `.test.ts`), `components/OfferPrint.tsx`, `app/.well-known/offerprint-public-key/route.ts`, `server/actions/verify.ts`, `components/verify/CtcMatchForm.tsx`, `app/verify/page.tsx`, `app/verify/[token]/page.tsx`
  - Step 6: `lib/offers/name-matches-email.ts` (+ `.test.ts`), `lib/offers/validate-batch.ts` (+ `.test.ts`), `lib/offers/status-rules.ts` (+ `.test.ts`), `lib/format.ts`, `server/offers/generate-letter-pdf.ts`, `server/offers/create-issued-offer.ts`, `server/offers/process-batches.ts`, `app/api/jobs/send-batch/route.ts`, `app/api/offers/sample-csv/route.ts`, `server/actions/offers.ts`, `components/hr/IssueOfferForms.tsx`, `components/hr/BatchCountdown.tsx`, `app/hr/page.tsx`, `app/hr/issue/page.tsx`, `app/hr/batches/[id]/page.tsx`, `app/offers/[id]/page.tsx`
  - Step 7: `lib/ai/schemas.ts` (+ `.test.ts`), `lib/ai/detect-ai-instructions.ts` (+ `.test.ts`), `lib/ai/client.ts` (+ `.test.ts`), `lib/checks/run-checks.ts` (+ `.test.ts`), `server/actions/submissions.ts`, `components/OfferReceipt.tsx`, `components/candidate/UploadLetterFlow.tsx`, `app/candidate/upload/page.tsx`, `app/submissions/[id]/page.tsx`, `app/hr/queue/page.tsx`
  - Step 8: `lib/consent/fields.ts` (+ `.test.ts`), `server/actions/consent.ts`, `components/hr/RequestConsentForm.tsx`, `components/candidate/ShareLinkForm.tsx`, `app/hr/checks/page.tsx`, `app/share/[token]/page.tsx`, `app/candidate/page.tsx`
- **Manual checks for Shawaiz:**
  - Test QStash delayed batch delivery and email arrival on the live Vercel URL.
- **Files changed:**
  - `lib/domains/classify-email-domain.ts`, `lib/domains/classify-email-domain.test.ts`
  - `lib/permissions/index.ts`, `lib/permissions/index.test.ts`
  - `lib/crypto/phone-hash.ts`, `lib/documents/validate-file.ts`, `lib/documents/validate-file.test.ts`
  - `lib/auth-client.ts`
  - `server/domains/check-mx.ts`, `server/email/mailer.ts`, `server/rate-limit.ts`
  - `server/auth/better-auth.ts`, `server/auth/guards.ts`, `server/auth/guards.test.ts`, `server/auth/pending-signup.ts`
  - `server/documents/store.ts`, `server/actions/auth.ts`, `server/actions/org.ts`
  - `app/api/auth/[...all]/route.ts`, `app/api/documents/[id]/route.ts`, `app/api/org/auth-letter-template/route.ts`
  - `components/AppHeader.tsx`, `components/auth/*`, `components/settings/*`, `components/org/*`, `components/admin/*`
  - `app/login/page.tsx`, `app/signup/page.tsx`, `app/register-company/page.tsx`, `app/reset-password/page.tsx`, `app/settings/page.tsx`, `app/dashboard/page.tsx`, `app/staff/status/page.tsx`, `app/org/claim/[id]/page.tsx`, `app/org/team/page.tsx`, `app/org/settings/page.tsx`, `app/admin/page.tsx`, plus workspace shells (`/candidate`, `/hr`, `/coordinator`, `/insights`, `/notifications`)
  - `scripts/seed-admin.ts`, `package.json` (`db:seed` `--conditions=react-server`)
- **Decisions added:**
  - Pre-account OTP signups store hashed OTP + pending fields in `verification` until OTP succeeds; Better Auth handles login, sessions, and password-reset OTP.
  - `tsx --conditions=react-server` used for CLI scripts importing `server-only` modules.
- **Manual checks for Shawaiz:**
  - Run `npx tsx --conditions=react-server --env-file=.env.local scripts/seed-admin.ts` once `PLATFORM_ADMIN_EMAIL` / `PLATFORM_ADMIN_PASSWORD` are set in `.env.local`.
  - On the live URL with a real inbox: test candidate & staff signup OTP, verify Gmail rejection for staff, test company registration -> admin approval -> staff join approval.
- **Files changed:**
  - `drizzle.config.ts`, `drizzle/0000_nebulous_terrax.sql`, `drizzle/meta/*` (26 Postgres tables, enums, indexes, and checks)
  - `server/db/schema.ts`, `server/db/index.ts` (Neon serverless `Pool` + Drizzle ORM with Better Auth + Offerprint tables)
  - `lib/crypto/audit-chain.ts`, `lib/crypto/audit-chain.test.ts` (canonical JSON, SHA-256 chain hashing, `verifyAuditChain`)
  - `lib/crypto/document-encryption.ts`, `lib/crypto/document-encryption.test.ts` (AES-256-GCM encryption/decryption)
  - `server/audit/append-audit-entry.ts`, `server/audit/append-audit-entry.test.ts` (`pg_advisory_xact_lock` serialized append + Neon concurrency test)
  - `docs/PROGRESS.md`
- **Decisions added:**
  - `appendAuditEntry` computes `nextSeq = (lastEntry?.seq ?? 0) + 1` inside `pg_advisory_xact_lock` so `seq` stays contiguous even if an earlier transaction rolled back.
- **Manual checks for Shawaiz:**
  - None (migrations ran on Neon and concurrent-append test passed against Neon).
