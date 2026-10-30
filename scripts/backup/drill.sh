#!/usr/bin/env bash
# LOCAL restore drill: export the dev database with a throwaway custodian key, restore into
# a brand-new migrated database, verify the manifest. Run before launch and each quarter
# (the production drill uses the real custodian key and a scratch Supabase project).
set -euo pipefail
ROOT="$(cd "$(dirname "$0")/../.." && pwd)"; cd "$ROOT"
source dev/stack/env.sh
export PATH="$ROOT/dev/bin:$PATH" AGE_BIN="$ROOT/dev/bin/age"
SRC="postgres://${PGSUPERUSER}@${PGTCPHOST}:${PGPORT}/${DEV_DB}"
KEYDIR="$(mktemp -d)"; chmod 700 "$KEYDIR"; trap 'rm -rf "$KEYDIR"' EXIT
age-keygen -o "$KEYDIR/custodian.key" 2>/dev/null
RECIP="$(grep 'public key' "$KEYDIR/custodian.key" | cut -d' ' -f4)"
OUT="$(SOURCE_DATABASE_URL="$SRC" AGE_RECIPIENT="$RECIP" OUT_DIR="$KEYDIR/out" bash scripts/backup/export.sh 2>/dev/null)"
scripts/db-build.sh jldh_restore_drill >/dev/null
BACKUP_FILE="$OUT" AGE_IDENTITY="$KEYDIR/custodian.key" \
  TARGET_DATABASE_URL="postgres://${PGSUPERUSER}@${PGTCPHOST}:${PGPORT}/jldh_restore_drill" bash scripts/backup/restore.sh
