#!/usr/bin/env bash
# Restores an encrypted export into a TARGET database that already has every migration
# applied (for a local drill: scripts/db-build.sh <name>). Data only: triggers, policies
# and grants always come from the reviewed migrations, never from the backup.
#   BACKUP_FILE          the .tar.age file
#   AGE_IDENTITY         the custodian's private key file (supervised restore only)
#   TARGET_DATABASE_URL  owner connection to the freshly migrated target
# Verifies file hashes before restoring and the integrity manifest afterwards.
set -euo pipefail
: "${BACKUP_FILE:?}" "${AGE_IDENTITY:?}" "${TARGET_DATABASE_URL:?}"
AGE="${AGE_BIN:-age}"
umask 077
WORK="$(mktemp -d)"; trap 'rm -rf "$WORK"' EXIT
HERE="$(cd "$(dirname "$0")" && pwd)"

"$AGE" -d -i "$AGE_IDENTITY" "$BACKUP_FILE" | tar -C "$WORK" -xf -
(cd "$WORK" && sha256sum --quiet -c SHA256SUMS)
echo "backup created $(cat "$WORK/created-at.txt"); hashes verified"

# Replica mode: row triggers and FK checks do not fire while loading already-valid data
# (assumption U-7: the Supabase owner role may set this; verify before relying on it).
export PGOPTIONS="-c session_replication_role=replica"
psql -X -q -v ON_ERROR_STOP=1 "$TARGET_DATABASE_URL" <<'SQL'
-- Remove rows the migrations seed, so the restored copies are the only ones.
DELETE FROM public.meal_periods;
DELETE FROM public.staff_invariants;
SQL
pg_restore --data-only --no-owner --single-transaction --exit-on-error -d "$TARGET_DATABASE_URL" "$WORK/auth_users.dump"
pg_restore --data-only --no-owner --single-transaction --exit-on-error -d "$TARGET_DATABASE_URL" "$WORK/public.dump"
unset PGOPTIONS

psql -X -A -F'|' -t -v ON_ERROR_STOP=1 -f "$HERE/manifest.sql" "$TARGET_DATABASE_URL" > "$WORK/after.txt"
if diff -u "$WORK/manifest.txt" "$WORK/after.txt"; then
  echo "manifest matches: $(wc -l < "$WORK/after.txt") tables, row counts and checksums identical"
else
  echo "MANIFEST MISMATCH: do not promote this restore" >&2; exit 1
fi
OK=$(psql -X -A -t -c "SELECT public.check_staff_invariants()" "$TARGET_DATABASE_URL")
[ "$OK" = "t" ] || { echo "staff invariant check failed" >&2; exit 1; }
echo "staff invariant consistent; restore verified"
if [ -n "$(find "$WORK/photos" -type f 2>/dev/null | head -1)" ]; then
  KEEP="${PHOTO_RESTORE_DIR:-./restored-photos}"
  mkdir -p "$KEEP" && cp -r "$WORK/photos/." "$KEEP/"
  echo "photo files restored to $KEEP ($(find "$KEEP" -type f | wc -l) files): upload them to the menu-photos bucket with the same paths (docs/OPERATIONS.md, Restore)"
fi
