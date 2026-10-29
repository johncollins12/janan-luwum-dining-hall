#!/usr/bin/env bash
# Runs a command with the app pointed at the LOCAL stack (dev/stack). Local only.
set -euo pipefail
ROOT="$(cd "$(dirname "$0")/.." && pwd)"
source "$ROOT/dev/stack/env.sh"
export APP_ENV="${APP_ENV:-development}"
export SITE_URL="${SITE_URL:-http://localhost:3000}"
export SUPABASE_URL="http://127.0.0.1:${GATEWAY_PORT}"
export FEEDBACK_DATABASE_URL="postgres://feedback_writer:${PW_FEEDBACK_WRITER}@${PGTCPHOST}:${PGPORT}/${DEV_DB}"
# Cloudflare's documented always-pass TEST keys, verified by the local stand-in.
export TURNSTILE_SECRET_KEY="1x0000000000000000000000000000000AA"
export NEXT_PUBLIC_TURNSTILE_SITE_KEY="1x00000000000000000000AA"
export NEXT_PUBLIC_TURNSTILE_MODE="offline-test"
export TURNSTILE_VERIFY_URL="http://127.0.0.1:${TURNSTILE_MOCK_PORT}/turnstile/v0/siteverify"
export CLIENT_IP_HEADER="${CLIENT_IP_HEADER:-x-forwarded-for}"
unset SUPABASE_SERVICE_KEY_TEST_ONLY   # never visible to the app
exec "$@"
