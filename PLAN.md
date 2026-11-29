# PLAN.md: build order

Start every task with: "Read AGENTS.md and PLAN.md. Do step N. Read the files listed for that step.
Stop when its Done when list is true. Commit."

Build the UI of each feature inside its own step, following DESIGN.md. Step 13 is polish only.

## Step 0: pre-flight (Shawaiz, before any code)

- Accounts: GitHub (public repo), Vercel, Neon, Google AI Studio key, Gmail app password,
  Upstash (QStash + Redis).
- `cp .env.example .env.local` and fill it. Run `npx tsx scripts/generate-keys.ts` and paste the
  printed keys.
- `npm i -D tsx && npm i @google/genai` then
  `npx tsx --env-file=.env.local scripts/check-gemini.ts`. Note the working primary and fallback
  model IDs in `.env.local` and in Vercel.
- `git config core.hooksPath .githooks && chmod +x .githooks/commit-msg`
- Add the same env values in Vercel (Production and Preview).

## Step 1: skeleton deployed

Read: AGENTS.md sections 5, 6, 9, 17.
- Install the stack packages from AGENTS.md section 5.
- Folder layout: `src/app`, `src/components`, `src/lib`, `src/server`, `src/server/db`,
  `src/server/actions`, `src/server/queries`, `scripts`, `tests/e2e`.
- `src/lib/env.ts`: zod-validated env, fails fast in production, server only.
- `src/lib/constants.ts` with SPEC.md section 15.
- Security headers in `next.config`. Root layout with Plex fonts, tokens from DESIGN.md, skip link.
- `/api/health`: DB `select 1` and a Gemini ping (cached 10 minutes). Returns `{ db, ai }`.
- package.json scripts: `typecheck`, `lint` (eslint), `test` (vitest run), `test:e2e`, `db:generate`,
  `db:migrate`, `db:seed`.
- `vercel.json` cron (provided in the kit).

Done when:
- [ ] Live Vercel URL shows the landing shell and `/api/health` returns `{ "db": "ok", "ai": "ok" }`
- [ ] typecheck and lint pass, `env.test.ts` passes

## Step 2: database and audit chain

Read: docs/DATA_MODEL.md.
- Drizzle schema for every table in DATA_MODEL.md with indexes and checks. Migrations.
- `src/lib/crypto/audit-chain.ts` (hash, canonical JSON, `verifyAuditChain`) with tests.
- `src/server/audit/append-audit-entry.ts` using the advisory lock transaction.
- `src/lib/crypto/document-encryption.ts` (AES-256-GCM) with tests.

Done when:
- [ ] Migrations run on Neon. Tests prove a changed entry breaks the chain at the right `seq`.
- [ ] Two concurrent appends in a test keep the chain valid.

## Step 3: auth, accounts and permissions

Read: SPEC.md sections 3, 4.1, 4.2. AGENTS.md section 9.
- Better Auth: email + password, email OTP for verification and reset, Drizzle adapter, extra user
  fields. Nodemailer mailer in `src/server/email/`.
- `src/lib/domains/classify-email-domain.ts` (free, disposable, typo, work) with tests.
  `src/server/domains/check-mx.ts`.
- `src/lib/permissions/` (permission list, role defaults, `can(membership, permission, sanctions)`)
  with full tests. `requireSession()`, `requirePermission()` in `src/server/auth/`.
- Form A (candidate or staff) with the domain-state results and messages from SPEC 4.2.
- Login, logout, OTP screens, password reset. Rate limits on all of them.
- `scripts/seed-admin.ts` creates the platform admin from env.
- Candidate settings: extra emails with OTP, college email notice.

Done when:
- [ ] Sign up as candidate and as staff on the live URL with a real inbox, OTP works
- [ ] Gmail address rejected for staff with a clear message. Wrong OTP 5 times locks the attempt
- [ ] Permission tests cover allowed and denied paths for every permission

## Step 4: organizations

Read: SPEC.md sections 4.3 to 4.6.
- Form B, claim flow, proof page (DNS TXT check with `node:dns/promises`, authorization letter
  upload, downloadable letter template PDF).
- Admin review queue for claims with checklist, approve, reject, ask for more info.
- Join requests, member permissions, invite admins, remove members, two-admin banner.
- Takeover claims. Org settings: free fields, undo window (5 to 60), locked fields with change
  requests and admin review.
- Institution type and coordinator approval.

Done when:
- [ ] Register a company on the live URL, admin approves, owner approves a staff join request
- [ ] A second claim for a verified domain is blocked. Two pending claims: first approved wins
- [ ] Change request keeps old values until approved. Audit entries written for every step

## Step 5: signing, print and public verify page

Read: SPEC.md 5.5 and 8. DESIGN.md section 4.
- `src/lib/crypto/offer-signature.ts` (canonical payload, sign, verify) with tests.
- `src/lib/print/build-print-paths.ts` and the `<OfferPrint>` component with all states.
- `/verify/[token]`, landing "Check an offer letter" (code + email), CTC Match or No match with tight
  rate limit, `/.well-known/offerprint-public-key`.

Done when:
- [ ] Changing one signed field makes verification fail in tests
- [ ] The same hash always draws the same print. Different hashes differ (tests)
- [ ] Verify page shows no name or salary. CTC check answers only Match or No match

## Step 6: issuing offers

Read: SPEC.md 5.1 to 5.4 and 5.6.
- Single offer form with review screen. CSV upload with preview flags (`validate-batch.ts`,
  `name-matches-email.ts`, typo list, outlier rule) and "I've checked this" ticks.
- Batches: countdown, Undo batch, Send now, QStash delayed job, `processDueBatches()`.
- Issued letter PDF with code and QR. Optional company PDF attach (store hash).
- Emails to candidates (no details in email). Linking by any verified email.
- Candidate offer list and offer page: This is me, Not me, Details look wrong, Accept, Decline,
  confirm Joined. Company: Withdraw (reason), mark Joined.

Done when:
- [ ] CSV with a shifted row and a gmial.com typo shows both flags
- [ ] Undo inside the window sends nothing. After the window, the email arrives on the live URL
- [ ] Status rules from SPEC 5.6 enforced and tested (who can change what)

## Step 7: candidate upload and checks

Read: SPEC.md 6. docs/AI.md 2.1, 2.2, 3.
- Upload with magic bytes check and encryption. Same-file shortcut.
- Gemini extraction with cache. unpdf text scan. Confirm-fields screen.
- `src/lib/checks/**`: every check in SPEC 6.3, `computeVerificationStatus`, field results,
  fingerprint. All pure and tested, including injection and duplicate fixtures.
- Issuer linking by domain, verification requests, org queue (confirm or reject with reason, org
  adopts and signs on confirm), HR email invite, count nudge for unaffiliated staff.
- Explanation call. Receipt UI. Scam warning box. Automatic cases.

Done when:
- [ ] Real upload of a demo letter matching an issued offer shows Verified with a full receipt
- [ ] Demo fake letter (domain mismatch + fee request) shows Rejected or Pending with the scam
      warning and opens a case against the domain
- [ ] Injection fixture raises `AI_INSTRUCTIONS_IN_DOCUMENT` and never changes status

## Step 8: consent and sharing

Read: SPEC.md 7.
- Consent requests (always "Request sent"), candidate approval by offer and field with expiry,
  revoke, decline. Share links (staff only, hashed token).
- Consented offer card with per-field verification, print and receipt. Access log on every view.
- Candidate activity page ("who saw what").

Done when:
- [ ] Request to an unknown email looks identical to a known one
- [ ] HR sees only approved fields. Revoke cuts access at once. Every view is in the log

## Step 9: checkpoint submission (optional but recommended)

- Build, deploy, submit once to see the score breakdown. Write the weakest areas into
  docs/DECISIONS.md and fix them in later steps.

## Step 10: fraud, sanctions, appeals

Read: SPEC.md 9. docs/AI.md 2.3.
- Report form (user), cases list and detail for admin, freeze, response window, company "acted
  alone or authorized", decision with evidence rule, sanctions with effects from SPEC 9.4
  (including reverting an org's verifications in the fraud period), appeals with a different admin.
- Sanction checks wired into `can()`. Phone hash carry-over shown to a new org as a restriction only.
- Case assistant with function calling and cited-id checks.
- Disputes (Not me, details wrong, withdrawal, rejection, joined) handled by the other party first,
  then an admin.

Done when:
- [ ] A sanction without proven or strong evidence cannot be saved (test)
- [ ] Suspended staff cannot issue on the live URL. Suspension ends on its date
- [ ] Case assistant facts show "Checked against records" or "Not confirmed" correctly

## Step 11: transparency dashboards

Read: SPEC.md 10.
- `src/lib/insights/k-anonymity.ts` with tests. SQL aggregates.
- Candidate insights and compare page. Coordinator dashboard. Org admin stats. Platform admin
  dashboard with charts (recharts, dynamic import) and the audit chain check page.

Done when:
- [ ] Any group with fewer than 3 offers is hidden (test and UI)
- [ ] Admin audit check reports OK on a clean DB and the exact `seq` after a manual edit

## Step 12: notifications, jobs, deletion

Read: SPEC.md 11 to 13.
- Notification center and all triggers in SPEC 11. Emails for items marked (E).
- Daily cron route with `CRON_SECRET`. Account deletion with 7-day grace and anonymization.

Done when:
- [ ] Each trigger in SPEC 11 creates an in-app notification (test per trigger group)
- [ ] Deletion anonymizes offers and keeps the audit chain valid (test)

## Step 13: polish, accessibility, unslop

Read: DESIGN.md (all).
- Screenshot every screen at 360 and 1280 px. Fix against DESIGN.md and the banned list.
- Empty, loading and error states everywhere. Keyboard pass. aria-live on checks.
- Lighthouse accessibility 100 on landing, verify page, candidate home, HR home.

Done when:
- [ ] No banned pattern left. Every screen has designed empty, loading and error states

## Step 14: demo data and end-to-end test

Read: docs/SEED.md.
- `scripts/seed-demo.ts` creates everything in SEED.md (labeled demo, `.example` domains).
- Generate the three demo letters as PDFs into `public/demo-letters/` for judges to try.
- Login page panel "Demo accounts" with roles and the shared demo password.
- Playwright: HR issues an offer, candidate sees it, HR requests consent, candidate approves CTC
  only, HR sees exactly that field.

Done when:
- [ ] Seed runs twice without errors (idempotent). Demo path in docs/SUBMISSION.md works on live

## Step 15: final review and submission

- README requirement map with real paths. EXPLAIN.md updated with anything that changed.
- Optional Claude Code review (docs/PROMPTS.md).
- Full test, lint, typecheck, build. Deploy. Test the live demo path end to end.
- Fill docs/SUBMISSION.md answers to match exactly what shipped. Final submission.

## Traceability: every decision from planning and where it is built

| Decision | Step |
|---|---|
| Statuses exactly as in the statement | 6, 7 |
| Issuer is the source of truth; candidate controls sharing | 5, 6, 7, 8 |
| Separate forms: A (candidate/staff), B (organization) | 3, 4 |
| No account until OTP; OTP limits; generic messages before OTP | 3 |
| Free, disposable, typo domains blocked for staff; MX check | 3 |
| Personal email warning for candidates; extra verified emails; college email | 3 |
| Org verification: CIN/LLPIN/GSTIN, website on domain, authorization letter or DNS TXT | 4 |
| Docs uploaded in app, never by email; "Ask for more info" | 4 |
| Second claim blocked when verified; parallel claims when unverified; 14-day expiry | 4 |
| Owner, admins with `manage_admins`, two-admin banner, takeover by DNS proof | 4 |
| Staff join by domain, admin approves and sets permissions | 3, 4 |
| Locked fields, change requests, old values active until approval | 4 |
| Institutions and coordinators, students linked by college email | 3, 4, 11 |
| Single form, CSV bulk, PDF attach, generated letter with QR | 6 |
| CSV checks: typos, duplicates, name vs email, outliers, CTC sum | 6 |
| Undo window configurable 5 to 60, default 10; Send now; QStash + fallback | 6 |
| Emails contain no details; offers link by any verified email | 6 |
| This is me / Not me / Details look wrong; Withdrawn with reason | 6 |
| Who changes which status; Joined confirmed by candidate; disputes | 6, 10 |
| Ed25519 signature, random verify token, public key endpoint | 5 |
| Public verify page, no PII, CTC Match or No match, rate limited | 5 |
| Gemini extraction, candidate confirms fields, field-level verification | 7 |
| Checks by strength (proven, strong, weak); status only from code | 7 |
| Issuer linking by domain; queue cases for each org state | 7 |
| Scam warning; candidate treated as victim | 7 |
| Prompt injection as a strong signal; AI never decides | 7, 10 |
| Consent by offer and field with expiry; "Request sent" always; access log | 8 |
| Share links for staff only | 8 |
| Reports, freeze, response, company answer, admin decision, appeals | 10 |
| Graded sanctions; restrict platform rights, not careers; phone hash carry-over | 10 |
| Company accountable by default; self-report keeps company clean | 10 |
| Revert org verifications in fraud period; domain blocklist | 10 |
| Case assistant with function calling and cited-id checks | 10 |
| k-anonymity (3+), candidate compare, coordinator, admin dashboards, trends | 11 |
| Hash-chained audit log instead of blockchain; admin chain check | 2, 11 |
| Notifications in-app plus email for key events | 12 |
| Offer expiry daily; reminders; claim expiry | 12 |
| Account deletion with anonymization (DPDP) | 12 |
| Encrypted document storage behind auth | 2, 7 |
| Fictional demo data on `.example` domains, labeled | 14 |
| Seeded platform admin, no UI | 3 |
