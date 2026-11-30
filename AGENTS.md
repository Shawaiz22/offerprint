# AGENTS.md: rules for building Offerprint

Before any change, read docs/QUALITY.md. A change is not done until `npm run check` passes and the Definition of done is met. Never lower thresholds, disable rules, skip tests or add eslint-disable to pass a check. Fix the code instead.

Read this file at the start of every task. Then read the files listed for your step in PLAN.md.
These rules win over your own habits. If a rule blocks you, write why in docs/DECISIONS.md and pick
the closest option that keeps the rule's intent.

## 1. What we are building

Offerprint ("Your offer's fingerprint") is our answer to the PromptWars 2026 problem statement
"OfferTrust: A Transparent and Verified Recruitment Offer Portal" (docs/PROBLEM_STATEMENT.md).

Core idea: an offer is verified only when the company that issued it confirms it. The candidate
decides who sees it.

How work is split:
- Code computes every fact and makes every status decision.
- Gemini reads documents and explains results. It never sets a status, verdict or sanction.
- Code verifies anything Gemini claims before it is shown as fact.
- Only a human platform admin decides fraud and sanctions.

Full product rules: SPEC.md. Tables: docs/DATA_MODEL.md. AI calls: docs/AI.md. Look and copy: DESIGN.md.

## 2. How we are scored (aim for 100 in every area, not a point less)

Round 1 is an AI review of this repo:
- High weight: Code Quality, Problem Statement Alignment
- Medium weight: Security, Efficiency
- Low weight: Testing, Accessibility (these separate close scores, so they still matter)

Then the top 10 get a human functional test. Disqualified for:
- static or hardcoded pages pretending to be features
- mock data shown as real
- AI output that did not come from a real call
- features that fail when tested
- a broken live link

So: every feature that exists must work end to end on the live deploy. A smaller set of working
features beats a larger set with one broken path.

## 3. Working style

- Do one step from PLAN.md per task. Stop when its "Done when" list is true. Commit.
- Do not start the next step unless asked.
- If SPEC.md does not cover a detail, choose the simplest option that keeps security, privacy and
  alignment. Add one line to docs/DECISIONS.md. Continue. Only stop to ask if it changes a requirement.
- Do not redo or re-plan finished steps.
- Keep the README requirement map (README.md) updated with real file paths when a feature lands.

## 4. Command cadence (do not waste time)

- During a step: do not run build, the full test suite or lint after every small edit.
- End of each step: `npm run typecheck` and `npx vitest related <changed files> --run`.
- End of each feature (several steps): `npm run test` and `npm run lint`.
- `npm run build`: only before a push that will deploy, and before a submission.
- Never run the same command twice without a change in between.
- Do not start long-running watchers or dev servers unless you need to look at a screen.

## 5. Stack (fixed, do not swap or add alternatives)

- Next.js (App Router, the version in package.json), TypeScript strict, Tailwind CSS
- Neon Postgres with Drizzle ORM. Use `drizzle-orm/neon-serverless` with the `Pool` from
  `@neondatabase/serverless` so transactions work (the audit chain needs them).
- Better Auth: email and password, email OTP plugin for email verification and password reset
- Gemini through `@google/genai`, server only
- Nodemailer with Gmail SMTP (app password)
- Upstash QStash (delayed batch sending), Upstash Ratelimit with Upstash Redis
- zod for every boundary, Vitest for tests, Playwright for one end-to-end flow
- `pdf-lib` (issued letters), `qrcode`, `unpdf` (PDF text layer), `papaparse` (CSV), `recharts`
- `tldts` (registrable domain), `free-email-domains`, `disposable-email-domains`
- Node built-ins: `node:crypto` (Ed25519, SHA-256, HMAC, AES-256-GCM), `node:dns/promises`

Check the installed version's docs for Better Auth and @google/genai APIs. Do not guess an API.

## 6. Next.js version notes

Check package.json first. For Next.js 16 or newer:
- `proxy.ts` replaces `middleware.ts`
- `params` and `searchParams` are Promises: always `await` them
- `next lint` is gone: lint with the ESLint CLI (`npm run lint` runs `eslint .`)
- Turbopack is the default bundler
- Use the structure create-next-app produced. No src/ folder. app/, components/, lib/, server/,
  scripts/ and tests/ sit at the project root. Do not move existing folders or change the @/*
  alias. Keep the existing ESLint, Tailwind and TypeScript setup and extend it instead of replacing
  it.
Never use the pages router.

## 7. Rendering and state

- Server Components by default. Fetch data on the server. No loading flicker on first paint.
- Mutations use Server Actions. Forms use `useActionState` for pending and error states.
- Add `"use client"` only where interaction needs it: CSV preview, charts, the undo timer, file
  pickers, consent field toggles. Keep client components small and leaf-level.
- Use Suspense with skeletons shaped like the real content for slow parts (Gemini calls, charts).
- No `useEffect` data fetching. No client-side fetch for data that can be rendered on the server.
- State lives in the right place:
  - server data: Server Components, refreshed with `revalidatePath` or `revalidateTag`
  - filters, tabs, pagination: URL search params
  - instant feedback: `useOptimistic`
  - no global store unless a real shared client state appears (write it in DECISIONS.md if so)

## 8. Gemini rule

- The model comes from env: `GEMINI_MODEL` (primary) and `GEMINI_FALLBACK_MODEL`.
- Do not research, change, compare or second-guess models. Shawaiz verified the model with
  `scripts/check-gemini.ts` before the build.
- All calls go through `lib/ai/client.ts` (timeout, one retry on the fallback model, schema
  validation, cache). Never call Gemini from client code. Never put the key in client bundles.

## 9. Security rules

- Every Server Action and route handler starts with `requireSession()` and, where needed,
  `requirePermission(permission, orgId)`. Never trust an ID from the client without checking that
  the user may act on it.
- Validate every input with zod. Set max lengths on every string. Reject unknown keys.
- Files: check magic bytes (PDF, PNG, JPEG, WebP only), max 2 MB. Store encrypted (AES-256-GCM with
  `DOCUMENT_ENCRYPTION_KEY`). Serve only through an auth-checked route. Never a public URL.
- Rate limit: login, signup, OTP send and verify, upload, consent requests, public verify page and
  its CTC match check (tight), fraud reports.
- Secrets only in env. `server-only` import in every module that touches secrets or the DB.
- Security headers in `next.config`: Content-Security-Policy, Strict-Transport-Security,
  X-Content-Type-Options, X-Frame-Options DENY, Referrer-Policy, Permissions-Policy.
- Share link and verify tokens: random, at least 128 bits. Store only the SHA-256 hash of share
  tokens.
- Phone numbers: store an HMAC-SHA256 hash with `PHONE_HASH_PEPPER` for sanction matching.
- Never log personal data, tokens, OTPs or document contents.
- Errors shown to users never leak internals (stack traces, SQL, model names).
- Before OTP succeeds, never reveal anything about a domain or an account (generic messages).

## 10. Prompt injection rules

- Documents, report text, appeal text and any user text sent to Gemini are untrusted data.
- System instructions are fixed in code. Untrusted text goes inside clearly marked data blocks with
  the instruction to treat it as data only.
- Every response is parsed with a zod schema. Enums for labels. Unknown keys and invalid output are
  discarded, never "fixed" by hand.
- AI output never sets or changes a status, verdict, permission or sanction.
- Scan the PDF text layer (unpdf) and every extracted string for instructions aimed at AI
  (see docs/AI.md). A hit is a strong check signal: "letter contains instructions aimed at AI".
- Tool calling: read-only tools, fixed allowlist, arguments validated, scope bound on the server to
  the current case. Every cited ID is checked by code before it is shown as verified.
- Render all AI text as plain text. No HTML, no markdown rendering, no clickable links from AI text.
- Tests must include injection fixtures that prove statuses do not change and the flag fires.

## 11. Data honesty rules (disqualification risks)

- Seed data is fictional and labeled "Demo data" in the UI wherever it appears.
- Every AI output on screen comes from a real call. If Gemini fails, show a clear error state with a
  retry, never fallback text that looks like AI output.
- No page exists only to look like a feature.

## 12. Code quality rules

- TypeScript strict. No `any`. No `as` casts to silence errors. No non-null `!` unless proven.
- Pure logic lives in `lib/**` with no DB, network or framework imports, and has tests.
  DB access lives in `server/**`. Pages and components stay thin.
- One job per module. Names say what things do (`computeVerificationStatus`, not `handleData`).
- Exported functions get a one-line JSDoc that says why or what for, not a restatement of the code.
- Server Actions return `{ ok: true, data } | { ok: false, error: { code, message, field? } }`.
- All tunable numbers live in `lib/constants.ts` (see SPEC.md section 15).
- No TODO, console.log, commented-out code, unused files or exports, placeholder text.
- Money is stored as integer rupees (annual). Dates stored in UTC, shown in IST (`Asia/Kolkata`).
  Format money with `Intl.NumberFormat("en-IN")` and show LPA where useful.

## 13. Efficiency rules

- Select only needed columns. Paginate every list (default 20). Add the indexes in DATA_MODEL.md.
- No N+1 queries: join or batch.
- Aggregations happen in SQL, not by loading rows into memory.
- Dynamic import for heavy client code (recharts) and heavy server code paths (pdf-lib, unpdf).
- Gemini gets only what it needs: the document for extraction, computed check results for
  explanations. Cache AI results by input hash (`ai_cache` table).
- Bounded everything: max upload size, max CSV rows (200), max AI tool rounds (5), max string lengths.

## 14. Testing rules

- Every module in `lib/**` has a `*.test.ts` next to it, including edge cases.
- Server Actions with permission rules get tests for allowed and denied paths (mock the session and
  DB layer at the boundary).
- Injection fixtures, duplicate fixtures, CSV fixtures with typos and shifted rows.
- One Playwright flow on the main path (see PLAN.md step 14). E2E may stub Gemini; the app may not.

## 15. Accessibility rules

- Every input has a visible label. Errors are linked with `aria-describedby` and announced.
- Visible focus rings. Full keyboard paths. Skip link. Logical heading order. `lang="en"`.
- Color is never the only signal: pair status colors with text and shapes.
- Status changes and check progress use `aria-live="polite"`.
- Tables have headers and captions. Icons that carry meaning have labels.
- Respect `prefers-reduced-motion`. Contrast at least WCAG AA.
- Touch targets at least 44 px. Works at 360 px width.

## 16. Design and copy

Follow DESIGN.md, including the banned list. Plain words, sentence case, active voice. Buttons say
what happens ("Check this letter", "Send for review"). Errors say what happened and what to do next.
No "Oops", no apologies, no buzzwords.

## 17. Git

- Conventional Commits (`feat:`, `fix:`, `test:`, `docs:`, `refactor:`, `chore:`). One logical
  change per commit.
- No co-author lines. The commit-msg hook in `.githooks/` blocks them.
- Never commit `.env*` files except `.env.example`.

## 18. Final polish

Antigravity builds the full app. At the end, if you think a focused review would raise the score,
say so in your final message and list what to review. Shawaiz may then run Claude Code with
docs/PROMPTS.md. If you think it is not needed, say that instead.

## Next.js notes from create-next-app

<!-- BEGIN:nextjs-agent-rules -->

## This is NOT the Next.js you know

This version has breaking changes — APIs, conventions, and file structure may all differ from your training data. Read the relevant guide in `node_modules/next/dist/docs/` (resolved from this file's directory; in monorepos the `next` package may not be visible from the repo root) before writing any code. Heed deprecation notices.

This block is written and re-added by `next dev` — verify at `node_modules/next/dist/server/lib/generate-agent-files.js`. Removing it from a diff only re-creates the uncommitted change; committing it with your work keeps the tree clean.

<!-- END:nextjs-agent-rules -->

<!-- BEGIN:nextjs-agent-feedback -->

## Report Next.js feedback

The project owner enabled `experimental.agentFeedback`, authorizing this feedback pass. When enabled, `next dev` writes this block and restores it if removed. Commit `AGENTS.md` with your work to keep the tree clean.

During the current user request, retain anonymized facts as feedback candidates for meaningful or recurring Next.js issues:

- Crashes, hangs, OOMs, or unexpected slowness
- Incorrect behavior, output, errors, or diagnostics
- Missing, unclear, or conflicting documentation
- Unexpected CLI, codemod, Skill, or upgrade behavior and non-obvious workarounds

Continue the current user request without reporting immediately. Routine debugging is not feedback. Verify changes before retaining them as feedback candidates. Never retain code, logs, paths, URLs, secrets, personal information, or project-specific data.

Retain qualifying friction even if it is later fixed or worked around; record the final outcome during the reporting pass.

Before the final response, run one reporting pass. If candidates remain, from this file's directory run `npx --no-install next internal agent-feedback-instructions` once without piping or truncating its output. Follow its output or error guidance. If a network sandbox blocks it, retry with network access; if it still returns no output, continue normally.

<!-- END:nextjs-agent-feedback -->
