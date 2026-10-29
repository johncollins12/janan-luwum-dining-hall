#!/usr/bin/env bash
# Database test suite: builds a clean template the way a Supabase project is built
# (real Supabase Auth migrations), then runs tests/db against per-file copies.
set -euo pipefail
ROOT="$(cd "$(dirname "$0")/.." && pwd)"
source "$ROOT/dev/stack/env.sh"
export TEMPLATE_DB="${TEMPLATE_DB:-jldh_template}"
"$ROOT/scripts/db-build.sh" "$TEMPLATE_DB" --template
cd "$ROOT" && npx vitest run --config vitest.db.config.mjs "$@"
