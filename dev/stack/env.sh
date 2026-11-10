#!/usr/bin/env bash
# Local development/test stack configuration. Generates throwaway local secrets on first
# use into dev/stack/.secrets (git-ignored). These are never production values.
_STACK_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
export PGHOST="${PGHOST:-/tmp}"
export PGTCPHOST="${PGTCPHOST:-127.0.0.1}"
export PGPORT="${PGPORT:-54329}"
export PGSUPERUSER="${PGSUPERUSER:-postgres}"
export DEV_DB="${DEV_DB:-jldh_dev}"
export GATEWAY_PORT="${GATEWAY_PORT:-54321}"
export AUTH_PORT="${AUTH_PORT:-54322}"
export REST_PORT="${REST_PORT:-54323}"
export TURNSTILE_MOCK_PORT="${TURNSTILE_MOCK_PORT:-54324}"
export STORAGE_MOCK_PORT="${STORAGE_MOCK_PORT:-54325}"
export MAIL_SINK_PORT="${MAIL_SINK_PORT:-54326}"
_SECRETS="$_STACK_DIR/.secrets"
if [ ! -f "$_SECRETS" ]; then
  _rand() { node -e "console.log(require('crypto').randomBytes(${1:-24}).toString('hex'))"; }
  {
    echo "PW_AUTHENTICATOR=$(_rand)"
    echo "PW_AUTH_ADMIN=$(_rand)"
    echo "PW_APP_OWNER=$(_rand)"
    echo "PW_FEEDBACK_WRITER=$(_rand)"
    echo "JWT_SECRET=$(_rand 32)"
    echo "RATE_LIMIT_SECRET=$(_rand 32)"
  } > "$_SECRETS"
  chmod 600 "$_SECRETS"
fi
set -a
# shellcheck disable=SC1090
source "$_SECRETS"
set +a
# Supabase-style API keys: HS256 JWTs signed with the local JWT secret.
_jwt() { node -e '
  const c=require("crypto");const [role,secret]=process.argv.slice(1);
  const b=o=>Buffer.from(JSON.stringify(o)).toString("base64url");
  const h=b({alg:"HS256",typ:"JWT"}),p=b({iss:"supabase-local",role,iat:1700000000,exp:2000000000});
  console.log(h+"."+p+"."+c.createHmac("sha256",secret).update(h+"."+p).digest("base64url"));' "$1" "$JWT_SECRET"; }
export SUPABASE_PUBLISHABLE_KEY="$(_jwt anon)"
export SUPABASE_SERVICE_KEY_TEST_ONLY="$(_jwt service_role)"
