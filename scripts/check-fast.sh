#!/bin/sh
# Fast pre-commit gate: typecheck, then lint and related tests for staged files only.
set -e
FILES=$(git diff --cached --name-only --diff-filter=ACMR | grep -E '\.(ts|tsx|mjs)$' || true)
npm run typecheck
if [ -z "$FILES" ]; then
  exit 0
fi
# shellcheck disable=SC2086
npx eslint $FILES
# shellcheck disable=SC2086
npx vitest related $FILES --run --passWithNoTests
