# PROGRESS.md

## Step 1: skeleton deployed
- **Status:** Ready for manual live-deploy check (local checks passing)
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
