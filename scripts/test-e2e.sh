#!/usr/bin/env bash
# End-to-end suite against the real local stack (Supabase Auth + PostgREST binaries) and a
# production build of the app. Uses its own database, never the dev one.
set -euo pipefail
ROOT="$(cd "$(dirname "$0")/.." && pwd)"; cd "$ROOT"
export DEV_DB=jldh_e2e E2E_PORT="${E2E_PORT:-3100}"
source dev/stack/env.sh
bash dev/stack/pg-up.sh >/dev/null
bash dev/stack/up.sh --fresh
mkdir -p test-results
node scripts/create-test-staff.mjs test-results/.staff.json
export APP_ENV=test SITE_URL="http://localhost:${E2E_PORT}"
NEXT_TELEMETRY_DISABLED=1 bash scripts/with-stack-env.sh npx next build >test-results/build.log 2>&1 || { tail -40 test-results/build.log; exit 1; }
if [ -z "${CI:-}" ]; then
  export CHROMIUM_PATH="$(node --input-type=module -e "import c from '@sparticuz/chromium'; console.log(await c.executablePath())")"
  export CHROMIUM_ARGS="$(node --input-type=module -e "import c from '@sparticuz/chromium'; console.log(c.args.filter(a => !a.startsWith('--headless') && a !== '--single-process').join(' '))")"
fi
export E2E_STAFF_FILE="$ROOT/test-results/.staff.json"
bash scripts/with-stack-env.sh npx playwright test "$@"
