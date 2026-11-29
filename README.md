# Offerprint: the OfferTrust portal

Your offer's fingerprint. An offer is verified only when the company that issued it confirms it.
The candidate decides who sees it.

Live: {live link}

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
| Candidate: registration and profile | |
| Candidate: upload offer letters | |
| Candidate: view verified offers (company, role, CTC, fixed, variable, status) | |
| Candidate: track status (Offered, Accepted, Declined, Withdrawn, Joined) | |
| Candidate: control what HR can see | |
| Candidate: notifications on verification or updates | |
| HR and Company: organization verification | |
| HR and Company: issue official offer letters | |
| HR and Company: verify candidate-submitted letters | |
| HR and Company: check if a candidate holds another offer | |
| HR and Company: view authorized compensation details | |
| HR and Company: track and update offer status | |
| Verification: document authenticity and HR/company identity | |
| Verification: unique offer ID | |
| Verification: duplicate offer detection | |
| Verification: statuses (Verified, Pending Verification, Rejected, Expired) | |
| Verification: digital audit trail | |
| Transparency: verified offers by company and role | |
| Transparency: compensation comparison for candidates | |
| Transparency: dashboard for placement coordinators and admins | |
| Transparency: no public exposure of confidential data | |
| Fraud: report fake or misleading offers | |
| Fraud: investigation and review before blacklisting | |
| Fraud: appeals and explanations | |
| Fraud: records of decisions and reasons | |
| Secure authentication and role-based access | |
| Candidate, HR, company and administrator dashboards | |
| Secure storage of sensitive documents | |
| Innovation: AI-based offer-letter fraud detection | |
| Innovation: OCR extraction of salary and company details | |
| Innovation: digital signatures and document verification | |
| Innovation: immutable verification records (hash-chained audit log) | |
| Innovation: automated duplicate offer detection | |
| Innovation: recruitment trends and compensation analytics | |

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

Tests: `npm run test`, `npm run test:e2e`. Checks: `npm run typecheck`, `npm run lint`.

## Security and privacy

Server-only AI calls and secrets, zod validation on every input, permission checks on every action,
rate limits, encrypted document storage behind login, hashed share tokens, security headers, no
personal data on public pages, field-level consent with view logs, account deletion with
anonymization. Details: SPEC.md.

## Docs

SPEC.md (behavior), docs/DATA_MODEL.md, docs/AI.md, DESIGN.md, docs/EXPLAIN.md, docs/DECISIONS.md.
