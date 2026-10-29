#!/usr/bin/env bash
# Builds one database the way a Supabase project is built, then applies the app migrations:
#   platform roles -> database owned by app_owner -> platform setup -> Supabase Auth
#   migrations (real binary) -> app migrations (as app_owner).
# Usage: scripts/db-build.sh <dbname> [--template]
# Local/disposable clusters only. Never point at a Supabase project.
set -euo pipefail
DB="${1:?database name}"; MODE="${2:-}"
ROOT="$(cd "$(dirname "$0")/.." && pwd)"
# shellcheck disable=SC1091
source "$ROOT/dev/stack/env.sh"

psqlsu() { psql -v ON_ERROR_STOP=1 -q -h "$PGHOST" -p "$PGPORT" -U "$PGSUPERUSER" "$@"; }

psqlsu -d postgres -v pw_authenticator="$PW_AUTHENTICATOR" -v pw_auth_admin="$PW_AUTH_ADMIN" \
  -v pw_app_owner="$PW_APP_OWNER" -f "$ROOT/dev/stack/platform-roles.sql" 2>&1 | grep -v "already been granted" || true

if psqlsu -d postgres -Atc "SELECT 1 FROM pg_database WHERE datname = '$DB'" | grep -q 1; then
  psqlsu -d postgres -c "ALTER DATABASE $DB WITH IS_TEMPLATE false" >/dev/null
  psqlsu -d postgres -c "DROP DATABASE $DB WITH (FORCE)"
fi
psqlsu -d postgres -c "CREATE DATABASE $DB OWNER app_owner"
psqlsu -d "$DB" -f "$ROOT/dev/stack/platform-db.sql"

# Real Supabase Auth migrations.
GOTRUE_DB_DRIVER=postgres GOTRUE_DB_NAMESPACE=auth \
GOTRUE_DB_MIGRATIONS_PATH="$ROOT/dev/bin/auth-migrations" \
DATABASE_URL="postgres://supabase_auth_admin:${PW_AUTH_ADMIN}@${PGTCPHOST}:${PGPORT}/${DB}?sslmode=disable" \
GOTRUE_JWT_SECRET="$JWT_SECRET" API_EXTERNAL_URL="http://localhost" GOTRUE_SITE_URL="http://localhost" \
  "$ROOT/dev/bin/auth" migrate >/tmp/jldh-auth-migrate.log 2>&1 || { cat /tmp/jldh-auth-migrate.log; exit 1; }
psqlsu -d "$DB" -f "$ROOT/dev/stack/platform-post-auth.sql"

for f in "$ROOT"/supabase/migrations/*.sql; do
  PGPASSWORD="$PW_APP_OWNER" psql -v ON_ERROR_STOP=1 -q -h "$PGTCPHOST" -p "$PGPORT" -U app_owner -d "$DB" -f "$f"
done
# Local-only password for the feedback role (production sets it out of band).
psqlsu -d postgres -c "ALTER ROLE feedback_writer PASSWORD '$PW_FEEDBACK_WRITER'" >/dev/null

if [ "$MODE" = "--template" ]; then
  psqlsu -d postgres -c "ALTER DATABASE $DB WITH IS_TEMPLATE true" >/dev/null
fi
echo "database $DB ready"
