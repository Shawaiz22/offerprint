# Offerprint: the OfferTrust portal

Your offer's fingerprint. An offer is verified only when the company that issued it confirms it.
The candidate decides who sees it.

Live: https://offerprint.vercel.app/

Demo video: {video link}

Built for PromptWars 2026, problem statement "OfferTrust: A Transparent and Verified Recruitment
Offer Portal" (docs/PROBLEM_STATEMENT.md).

## Try it

Demo accounts are listed on the login page. Sample letters (genuine, scam, hidden instructions) are
on the landing page under "Try with a sample letter". All demo data is fictional and uses `.example`
domains.

## How it works

1. A verified company issues an offer. Offerprint signs it (Ed25519) and gives it a code and QR.
2. A candidate uploads the letter they received. Gemini reads it into fields, the candidate confirms
   them, and code checks them against the issuer's record and for duplicates and scam signs.
3. Code sets the status. Gemini explains the result. A person decides anything called fraud.
4. Another company's HR sees an offer only with the candidate's field-level, time-limited consent.
5. Every change goes into a hash-chained audit log.

## Requirement map

The agent fills the file column with real paths as each feature lands.

| Statement requirement | Where in the code |
|---|---|
| Candidate: registration and profile | `app/signup/page.tsx`, `app/settings/page.tsx`, `server/auth/pending-signup.ts` |
| Candidate: upload offer letters | `app/candidate/upload/page.tsx`, `components/candidate/UploadLetterFlow.tsx`, `server/actions/submission-upload.ts`, `server/actions/submission-confirm.ts` |
| Candidate: view verified offers (company, role, CTC, fixed, variable, status) | `app/candidate/page.tsx`, `app/offers/[id]/page.tsx`, `app/submissions/[id]/page.tsx` |
| Candidate: track status (Offered, Accepted, Declined, Withdrawn, Joined) | `lib/offers/status-rules.ts`, `server/actions/offers-candidate.ts`, `app/offers/[id]/page.tsx` |
| Candidate: control what HR can see | `app/candidate/page.tsx`, `lib/consent/fields.ts`, `server/actions/consent-response.ts`, `server/actions/share-links.ts`, `app/share/[token]/page.tsx` |
| Candidate: notifications on verification or updates | `app/notifications/page.tsx`, `server/actions/deletion.ts` |
| HR and Company: organization verification | `app/register-company/page.tsx`, `app/org/claim/[id]/page.tsx`, `server/domains/check-mx.ts`, `app/admin/page.tsx` |
| HR and Company: issue official offer letters | `app/hr/issue/page.tsx`, `components/hr/BulkCsvOfferForm.tsx`, `server/actions/offers-batch.ts`, `lib/offers/validate-batch.ts`, `server/offers/create-issued-offer.ts`, `server/offers/generate-letter-pdf.ts` |
| HR and Company: verify candidate-submitted letters | `app/hr/queue/page.tsx`, `server/actions/verification-decision.ts` |
| HR and Company: check if a candidate holds another offer | `app/hr/checks/page.tsx`, `components/hr/RequestConsentForm.tsx`, `server/actions/consent-request.ts` |
| HR and Company: view authorized compensation details | `app/hr/checks/page.tsx`, `app/share/[token]/page.tsx`, `lib/consent/fields.ts` |
| HR and Company: track and update offer status | `app/hr/page.tsx`, `app/offers/[id]/page.tsx`, `server/actions/offers-company.ts` |
| Verification: document authenticity and HR/company identity | `app/verify/[token]/page.tsx`, `app/verify/page.tsx`, `lib/checks/run-checks.ts` |
| Verification: unique offer ID | `server/offers/create-issued-offer.ts`, `server/db/schema/offers.ts` |
| Verification: duplicate offer detection | `lib/checks/run-checks.ts`, `lib/crypto/offer-signature.ts` |
| Verification: statuses (Verified, Pending Verification, Rejected, Expired) | `lib/checks/run-checks.ts`, `components/OfferPrint.tsx`, `server/cron/daily.ts` |
| Verification: digital audit trail | `lib/crypto/audit-chain.ts`, `server/audit/append-audit-entry.ts`, `app/admin/audit/page.tsx` |
| Transparency: verified offers by company and role | `app/insights/page.tsx`, `server/queries/insights.ts`, `lib/insights/k-anonymity.ts` |
| Transparency: compensation comparison for candidates | `app/insights/page.tsx`, `lib/insights/k-anonymity.ts` |
| Transparency: dashboard for placement coordinators and admins | `app/coordinator/page.tsx`, `app/admin/page.tsx`, `components/admin/AdminTrendsChart.tsx` |
| Transparency: no public exposure of confidential data | `app/verify/[token]/page.tsx`, `server/actions/verify.ts`, `lib/insights/k-anonymity.ts` |
| Fraud: report fake or misleading offers | `app/report/page.tsx`, `components/fraud/ReportFraudForm.tsx`, `server/actions/fraud-report.ts` |
| Fraud: investigation and review before blacklisting | `app/admin/cases/[id]/page.tsx`, `app/cases/[id]/page.tsx`, `lib/fraud/evidence-rule.ts` |
| Fraud: appeals and explanations | `app/cases/[id]/page.tsx`, `app/admin/cases/[id]/page.tsx`, `server/actions/fraud-participant.ts` |
| Fraud: records of decisions and reasons | `server/actions/fraud-admin.ts`, `server/fraud/apply-decision.ts`, `server/audit/append-audit-entry.ts` |
| Secure authentication and role-based access | `server/auth/better-auth.ts`, `server/auth/guards.ts`, `lib/permissions/index.ts`, `server/rate-limit.ts` |
| Candidate, HR, company and administrator dashboards | `app/candidate/page.tsx`, `app/hr/page.tsx`, `app/org/team/page.tsx`, `app/admin/page.tsx` |
| Secure storage of sensitive documents | `lib/crypto/document-encryption.ts`, `lib/documents/validate-file.ts`, `server/documents/store.ts`, `app/api/documents/[id]/route.ts` |
| Innovation: AI-based offer-letter fraud detection | `lib/ai/client.ts`, `lib/ai/detect-ai-instructions.ts`, `server/ai/case-assistant.ts` |
| Innovation: OCR extraction of salary and company details | `lib/ai/client.ts`, `lib/ai/schemas.ts`, `server/actions/submission-upload.ts` |
| Innovation: digital signatures and document verification | `lib/crypto/offer-signature.ts`, `app/.well-known/offerprint-public-key/route.ts`, `components/OfferPrint.tsx` |
| Innovation: immutable verification records (hash-chained audit log) | `lib/crypto/audit-chain.ts`, `server/audit/append-audit-entry.ts`, `app/admin/audit/page.tsx` |
| Innovation: automated duplicate offer detection | `lib/checks/run-checks.ts`, `lib/crypto/offer-signature.ts` |
| Innovation: recruitment trends and compensation analytics | `app/insights/page.tsx`, `components/admin/AdminTrendsChart.tsx`, `server/queries/insights.ts` |
| Added since last submission: bulk CSV batches with undo and delayed send | `server/actions/offers-batch.ts`, `server/offers/process-batches.ts`, `components/hr/CsvPreviewTable.tsx` |
| Added since last submission: account deletion with grace period | `server/actions/deletion.ts`, `server/deletion/execute-deletion.ts`, `server/cron/daily.ts` |
| Added since last submission: extra verified emails per user | `server/actions/auth/extra-email.ts`, `components/settings/ExtraEmailsPanel.tsx` |
| Added since last submission: company claim review and takeover | `server/actions/org/claim-proof.ts`, `server/actions/org/claim-decision.ts`, `server/org/claim-review.ts` |
| Added since last submission: fraud case sanctions and demo seed | `server/fraud/sanction-subject.ts`, `scripts/seed-demo.ts` |
| Quality: enforced limits, coverage, unused-code check, hooks, CI | `docs/QUALITY.md`, `eslint.config.mjs`, `vitest.config.mts`, `knip.json`, `.github/workflows/quality.yml` |
| Quality: component tests and axe checks on every main route | `components/hr/BulkCsvOfferForm.test.tsx`, `tests/e2e/a11y.spec.ts`, `tests/e2e/main-flow.spec.ts` |

## Stack

Next.js (App Router), TypeScript, Tailwind CSS, Neon Postgres with Drizzle, Better Auth, Gemini via
`@google/genai`, Upstash QStash and Ratelimit, Nodemailer, Vitest, Playwright.

## Run locally

```bash
cp .env.example .env.local   # fill in values
npx tsx scripts/generate-keys.ts
npm install
npm run db:migrate
npm run db:seed
npm run dev
```

Tests: `npm run test`, `npm run test:e2e`. Quality gate: `npm run check` (typecheck, lint, tests with coverage, knip). See docs/QUALITY.md.

## Security and privacy

Server-only AI calls and secrets, zod validation on every input, permission checks on every action,
rate limits, encrypted document storage behind login, hashed share tokens, security headers, no
personal data on public pages, field-level consent with view logs, account deletion with
anonymization. Details: SPEC.md.

## Docs

SPEC.md (behavior), docs/DATA_MODEL.md, docs/AI.md, DESIGN.md, docs/EXPLAIN.md, docs/DECISIONS.md.
