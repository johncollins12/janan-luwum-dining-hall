#!/usr/bin/env bash
# Encrypted logical export (v3 section 6.3, second backup layer).
#   SOURCE_DATABASE_URL   connection with read access to public.* and auth.users
#   AGE_RECIPIENT         public key of the client's key custodian (age1...)
#   OUT_DIR               where to write the encrypted file (client-controlled storage)
# Writes OUT_DIR/jldh-<UTC timestamp>.tar.age. Plaintext only ever exists in a private
# temporary directory that is removed on exit. Contains personal data: keep it private.
set -euo pipefail
: "${SOURCE_DATABASE_URL:?}" "${AGE_RECIPIENT:?}" "${OUT_DIR:?}"
AGE="${AGE_BIN:-age}"
umask 077
WORK="$(mktemp -d)"; trap 'rm -rf "$WORK"' EXIT
STAMP="$(date -u +%Y%m%dT%H%M%SZ)"
HERE="$(cd "$(dirname "$0")" && pwd)"

pg_dump --data-only --format=custom --no-owner --no-privileges --schema=public \
  --file="$WORK/public.dump" "$SOURCE_DATABASE_URL"
pg_dump --data-only --format=custom --no-owner --no-privileges --table=auth.users \
  --file="$WORK/auth_users.dump" "$SOURCE_DATABASE_URL"
psql -X -A -F'|' -t -v ON_ERROR_STOP=1 -f "$HERE/manifest.sql" "$SOURCE_DATABASE_URL" > "$WORK/manifest.txt"
psql -X -A -t -c "SELECT max(version) FROM supabase_migrations.schema_migrations" "$SOURCE_DATABASE_URL" \
  > "$WORK/migration-version.txt" 2>/dev/null || echo "unknown" > "$WORK/migration-version.txt"
echo "$STAMP" > "$WORK/created-at.txt"
(cd "$WORK" && sha256sum public.dump auth_users.dump manifest.txt > SHA256SUMS)

mkdir -p "$OUT_DIR"
tar -C "$WORK" -cf - public.dump auth_users.dump manifest.txt migration-version.txt created-at.txt SHA256SUMS \
  | "$AGE" -r "$AGE_RECIPIENT" -o "$OUT_DIR/jldh-$STAMP.tar.age"
echo "$OUT_DIR/jldh-$STAMP.tar.age"
