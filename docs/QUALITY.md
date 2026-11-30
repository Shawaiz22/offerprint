# Quality standard

The repo enforces its own quality. Any agent or person changing code follows this file.

## Scores

| Area | Baseline | Target |
| --- | --- | --- |
| Code Quality | 86 | 100 |
| Testing | 81 | 100 |
| Accessibility | 96 | 100 |
| Security | 99 | 100 |
| Problem Statement Alignment | 99 | 100 |
| Efficiency | 100 | 100 |

No area may drop below its baseline.

## Definition of done (any change)

- [ ] a. `npm run check` passes: typecheck, lint, tests with coverage thresholds, unused-code check (knip).
- [ ] b. New or changed logic in `lib/` or `server/` has tests for normal, edge and denied paths.
- [ ] c. New UI follows DESIGN.md and passes the jsx-a11y lint rules. New routes are added to the Playwright axe check (`tests/e2e/a11y.spec.ts`).
- [ ] d. New features are added to the README requirement map with real file paths.
- [ ] e. Security rules (AGENTS.md section 9) and AI rules (section 10) still hold.
- [ ] f. No new environment variables or services unless Shawaiz asks.
- [ ] g. Efficiency rules (AGENTS.md section 13) still hold: no N+1, SQL aggregates, pagination.

## Enforced limits

| Limit | Value | Where |
| --- | --- | --- |
| Lines per file | 300 | ESLint `max-lines` |
| Lines per function | 80 (120 in `.tsx`) | ESLint `max-lines-per-function` |
| Cyclomatic complexity | 12 | ESLint `complexity` |
| Nesting depth | 4 | ESLint `max-depth` |
| Parameters | 4 | ESLint `max-params` (use an options object) |
| Coverage, `lib/**` and `server/**` | 90% lines, statements, functions; 85% branches | `vitest.config.mts` |

Test files are exempt from the size limits. Also errors: `any`, non-null `!`, inline type imports, `==`, unused vars, `console` (except in `scripts/`).

When code hits a limit, split it: pull pure logic into `lib/`, one job per module, small helpers with names that say what they do, a params object instead of many arguments. Do not raise a limit.

## Never

Lower a threshold, disable a rule, skip a test, or add `eslint-disable` to pass a check. Fix the code.

## Commands

- `npm run check`: full gate (also the pre-push hook and CI).
- `npm run check:fast`: typecheck, lint and related tests for staged files (pre-commit hook).
- Hooks live in `.githooks`; enable with `git config core.hooksPath .githooks`.
