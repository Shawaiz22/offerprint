# DECISIONS.md

One line per decision. Newest at the bottom. The agent appends here when SPEC.md does not cover a
detail.

## Made during planning

- Name: Offerprint. Tagline: "Your offer's fingerprint." README title keeps "the OfferTrust portal".
- Statuses use the statement's exact names. No new statuses; extra meaning goes in reasons or records.
- Blockchain replaced by Ed25519-signed offers plus a hash-chained audit log; public chain anchoring
  is a stated next step.
- Login is email + password. Email OTP proves the inbox at signup and for password reset. Chosen so
  judges can use seeded demo accounts without inbox access.
- OTP codes, not magic links: corporate mail scanners often open links before the person does.
- Gmail SMTP for email, because a sending service without a verified domain only reaches our own
  inbox.
- Documents stored encrypted in Postgres (max 2 MB) and served only through an auth-checked route.
- Organizations are matched by registrable email domain, never by name.
- One active membership per person. Agencies act only in their own name today.
- Sanctions restrict platform trust rights, never employability. Phone hash links staff sanctions
  across companies. SMS verification is a next step.
- Coordinators see students' offer status and company (notice shown when the college email is
  added), never individual salary.
- Experience verification for current employers was considered and cut: not in the statement, and it
  could expose a candidate's job search to their employer.
- Demo accounts share one password shown on the login page. Demo rows are labeled and can be reset.

## Made during build

- Step 1: Added `vitest.config.mts` aliasing `server-only` to `server-only/empty.js` so unit tests can import `lib/env.ts` and server modules without Next.js RSC runtime.
- Step 1: `/api/health` caches a passing Gemini ping in module memory for 10 minutes (`ok` only; errors are not cached so transient failures recover immediately).
- Step 2: `appendAuditEntry` computes `nextSeq = (lastEntry?.seq ?? 0) + 1` inside `pg_advisory_xact_lock` so `seq` stays contiguous even if an earlier transaction rolled back.
- Step 3: Pre-account OTP signups (Form A & Form B) store hashed OTP + pending fields in `verification` until OTP succeeds so no `user` row is created before verification; Better Auth handles login, sessions, and password-reset OTP.
- Step 3: `scripts/` CLI scripts using `server-only` modules run with `tsx --conditions=react-server`.
