#!/usr/bin/env bash
# Starts the local Supabase-equivalent stack against an already-running Postgres:
#   Supabase Auth (real binary), PostgREST (real binary), gateway, Turnstile stand-in.
# Usage: dev/stack/up.sh [--fresh]   (--fresh rebuilds the dev database first)
set -euo pipefail
ROOT="$(cd "$(dirname "$0")/../.." && pwd)"
source "$ROOT/dev/stack/env.sh"
RUN="$ROOT/dev/stack/.run"; mkdir -p "$RUN"; chmod 700 "$RUN"
[ "${1:-}" = "--fresh" ] && "$ROOT/scripts/db-build.sh" "$DEV_DB"
"$ROOT/dev/stack/down.sh" >/dev/null 2>&1 || true

start() { # name, command...
  local name="$1"; shift
  setsid nohup "$@" >"$RUN/$name.log" 2>&1 < /dev/null &
  echo $! >"$RUN/$name.pid"
}

GOTRUE_API_HOST=127.0.0.1 PORT="$AUTH_PORT" \
API_EXTERNAL_URL="http://127.0.0.1:${GATEWAY_PORT}/auth/v1" \
GOTRUE_SITE_URL="${SITE_URL:-http://localhost:3000}" \
GOTRUE_URI_ALLOW_LIST="${SITE_URL:-http://localhost:3000}/**" \
GOTRUE_DB_DRIVER=postgres GOTRUE_DB_NAMESPACE=auth \
GOTRUE_DB_MIGRATIONS_PATH="$ROOT/dev/bin/auth-migrations" \
DATABASE_URL="postgres://supabase_auth_admin:${PW_AUTH_ADMIN}@${PGTCPHOST}:${PGPORT}/${DEV_DB}?sslmode=disable" \
GOTRUE_JWT_SECRET="$JWT_SECRET" GOTRUE_JWT_EXP=3600 GOTRUE_JWT_AUD=authenticated \
GOTRUE_JWT_DEFAULT_GROUP_NAME=authenticated GOTRUE_JWT_ADMIN_ROLES=service_role \
GOTRUE_DISABLE_SIGNUP=true GOTRUE_EXTERNAL_EMAIL_ENABLED=true GOTRUE_MAILER_AUTOCONFIRM=true \
GOTRUE_SMTP_HOST=127.0.0.1 GOTRUE_SMTP_PORT="$MAIL_SINK_PORT" GOTRUE_SMTP_ADMIN_EMAIL=noreply@jldh.test GOTRUE_SMTP_SENDER_NAME="Janani Luwum Dining Hall" \
GOTRUE_MAILER_URLPATHS_RECOVERY=/auth/v1/verify GOTRUE_MAILER_URLPATHS_INVITE=/auth/v1/verify GOTRUE_MAILER_URLPATHS_CONFIRMATION=/auth/v1/verify GOTRUE_MAILER_URLPATHS_EMAIL_CHANGE=/auth/v1/verify \
GOTRUE_SMTP_MAX_FREQUENCY=1s GOTRUE_RATE_LIMIT_EMAIL_SENT=1000 GOTRUE_PASSWORD_MIN_LENGTH=12 \
GOTRUE_EXTERNAL_PHONE_ENABLED=false GOTRUE_PASSWORD_MIN_LENGTH=12 \
GOTRUE_RATE_LIMIT_TOKEN_REFRESH=1000 GOTRUE_RATE_LIMIT_VERIFY=1000 GOTRUE_LOG_LEVEL=warn \
  start auth "$ROOT/dev/bin/auth" serve

umask 077
cat >"$RUN/postgrest.conf" <<CONF
db-uri = "postgres://authenticator:${PW_AUTHENTICATOR}@${PGTCPHOST}:${PGPORT}/${DEV_DB}"
db-schemas = "public"
db-anon-role = "anon"
jwt-secret = "${JWT_SECRET}"
server-host = "127.0.0.1"
server-port = ${REST_PORT}
db-pool = 10
db-max-rows = 1000
log-level = "warn"
CONF
start rest "$ROOT/dev/bin/postgrest" "$RUN/postgrest.conf"
start gateway node "$ROOT/dev/stack/gateway.mjs"
start turnstile node "$ROOT/dev/stack/turnstile-mock.mjs"
mkdir -p "$RUN/storage" "$RUN/mail"
MAIL_SINK_DIR="$RUN/mail" start mail node "$ROOT/dev/stack/mail-sink.mjs"
STORAGE_MOCK_DIR="$RUN/storage" start storage node "$ROOT/dev/stack/storage-mock.mjs"

for i in $(seq 1 60); do
  a=$(curl -s -o /dev/null -w "%{http_code}" -H "apikey: $SUPABASE_PUBLISHABLE_KEY" "http://127.0.0.1:${GATEWAY_PORT}/auth/v1/health" || true)
  r=$(curl -s -o /dev/null -w "%{http_code}" -H "apikey: $SUPABASE_PUBLISHABLE_KEY" "http://127.0.0.1:${GATEWAY_PORT}/rest/v1/meal_periods" || true)
  if [ "$a" = "200" ] && [ "$r" = "200" ]; then echo "stack up: auth $a, rest $r (gateway :$GATEWAY_PORT)"; exit 0; fi
  sleep 0.5
done
echo "stack failed to start; logs in $RUN" >&2; tail -n 20 "$RUN"/*.log >&2; exit 1
