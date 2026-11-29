# PROMPTS.md: what to paste into the coding agents

## Antigravity: first task (planning mode)

Read AGENTS.md, PLAN.md, SPEC.md, DESIGN.md and everything in docs/. Do not write code yet.
Reply with: (1) anything in these files that conflicts or is unclear, (2) the folder layout you will
use, (3) the package list with exact versions you will install. Keep it short.

## Antigravity: every step (fast mode for execution)

Read AGENTS.md and PLAN.md. Do step {N}. Read the files listed for that step. Follow the command
cadence in AGENTS.md section 4. Stop when every Done when item is true. Commit with Conventional
Commits. Reply with what you built, the files changed, and any line you added to docs/DECISIONS.md.

## Antigravity: fix a problem

Read AGENTS.md. {Describe what is wrong and where.} Fix only this. Add or update a test that would
have caught it. Run typecheck and the related tests only. Commit.

## Antigravity: screen review (browser agent)

Open {route} at 360 px and 1280 px as {demo user}. Take screenshots. Compare with DESIGN.md
sections 3 to 8. List every mismatch and every banned pattern with file and line. Fix them. Take new
screenshots to confirm.

## Antigravity: score review after a submission

Here is the score breakdown: {paste}. Read AGENTS.md section 2. For the lowest scores, list the most
likely causes in this repo with file paths, ordered by impact. Fix the top three. Do not change
features.

## Claude Code: final review (optional, only if the coder recommends it)

Read AGENTS.md, SPEC.md and README.md. Review src/lib, src/server and src/app/api for code
quality, efficiency and security problems that an automated code assessment would penalize. Fix
only clear problems, each with a test where possible. Then fill test gaps in src/lib. Then check the
README requirement map against real file paths and fix it. Do not add features. Do not change the
Gemini model. Summarize what you changed.

## Claude Code: unslop pass

Scan UI components, copy, README and docs for AI tells listed in DESIGN.md sections 7 and 8.
List each with file and line, then fix them. Do not change behavior.
