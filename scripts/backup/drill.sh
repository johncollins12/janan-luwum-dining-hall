#!/usr/bin/env bash
# LOCAL/CI restore drill. Self-contained: builds a sample source database (draft seed
# content, a staff Administrator and one feedback message), exports it with a throwaway
# custodian key, restores into a brand-new migrated database and verifies the manifest.
# Run before launch and each quarter (the production drill uses the real custodian key
# and a scratch Supabase project).
set -euo pipefail
ROOT="$(cd "$(dirname "$0")/../.." && pwd)"; cd "$ROOT"
source dev/stack/env.sh
export PATH="$ROOT/dev/bin:$PATH" AGE_BIN="$ROOT/dev/bin/age"
SRC_DB=jldh_drill_src
DST_DB=jldh_restore_drill
echo "tools: $(pg_dump --version) | $(psql --version) | age $(age --version)"

echo "== building sample source database"
scripts/db-build.sh "$SRC_DB" | tail -1
PGPASSWORD="$PW_APP_OWNER" psql -X -q -v ON_ERROR_STOP=1 -h "$PGTCPHOST" -p "$PGPORT" -U app_owner -d "$SRC_DB" \
  -f supabase/seed/content-drafts.sql
SU_SRC="postgres://${PGSUPERUSER}@${PGTCPHOST}:${PGPORT}/${SRC_DB}"
ADMIN_ID="$(psql -X -A -t -q -v ON_ERROR_STOP=1 "$SU_SRC" -c \
  "INSERT INTO auth.users (id, email, raw_user_meta_data) VALUES (gen_random_uuid(), 'drill.admin@staff.test', '{\"full_name\":\"Drill Admin\"}') RETURNING id" | head -1)"
PGPASSWORD="$PW_APP_OWNER" psql -X -q -v ON_ERROR_STOP=1 -h "$PGTCPHOST" -p "$PGPORT" -U app_owner -d "$SRC_DB" \
  -v id="$ADMIN_ID" -f scripts/ops/bootstrap-first-admin.sql >/dev/null
PGPASSWORD="$PW_FEEDBACK_WRITER" psql -X -q -v ON_ERROR_STOP=1 -h "$PGTCPHOST" -p "$PGPORT" -U feedback_writer -d "$SRC_DB" -c \
  "SELECT public.submit_feedback(repeat('a', 64), 'food', 'Drill feedback message with personal data', 4::smallint, 'visitor', 'Drill Person', 'drill@example.test', true)" >/dev/null

echo "== exporting with a throwaway custodian key"
KEYDIR="$(mktemp -d)"; chmod 700 "$KEYDIR"; trap 'rm -rf "$KEYDIR"' EXIT
age-keygen -o "$KEYDIR/custodian.key" 2>/dev/null
RECIP="$(grep 'public key' "$KEYDIR/custodian.key" | cut -d' ' -f4)"
OUT="$(SOURCE_DATABASE_URL="$SU_SRC" AGE_RECIPIENT="$RECIP" OUT_DIR="$KEYDIR/out" bash scripts/backup/export.sh | tail -1)"
echo "exported $(basename "$OUT") ($(stat -c %s "$OUT") bytes)"
if grep -q "Drill feedback message" "$OUT"; then echo "plaintext found in encrypted export" >&2; exit 1; fi

echo "== restoring into a fresh migrated database"
scripts/db-build.sh "$DST_DB" | tail -1
BACKUP_FILE="$OUT" AGE_IDENTITY="$KEYDIR/custodian.key" \
  TARGET_DATABASE_URL="postgres://${PGSUPERUSER}@${PGTCPHOST}:${PGPORT}/${DST_DB}" bash scripts/backup/restore.sh
