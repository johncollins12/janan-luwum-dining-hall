#!/usr/bin/env bash
# Encrypted logical export (v3 section 6.3, second backup layer).
#   SOURCE_DATABASE_URL   connection with read access to public.* and auth.users
#   AGE_RECIPIENT         public key of the client's key custodian (age1...)
#   OUT_DIR               where to write the encrypted file (client-controlled storage)
#   SUPABASE_URL          (optional) project URL; when set, every photo the database references
#                         is downloaded from the public bucket and included (decision A-19)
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
mkdir -p "$WORK/photos"
if [ -n "${SUPABASE_URL:-}" ]; then
  psql -X -A -t -v ON_ERROR_STOP=1 "$SOURCE_DATABASE_URL" -c \
    "SELECT image_path FROM public.menu_meal_photos UNION SELECT thumb_path FROM public.menu_meal_photos
     UNION SELECT image_path FROM public.gallery_photos UNION SELECT thumb_path FROM public.gallery_photos
     UNION SELECT image_path FROM public.product_entries UNION SELECT thumb_path FROM public.product_entries" \
    > "$WORK/photo-paths.txt"
  while IFS= read -r path; do
    [ -z "$path" ] && continue
    case "$path" in meals/*|gallery/*|products/*) ;; *) echo "unexpected photo path skipped" >&2; continue ;; esac
    mkdir -p "$WORK/photos/$(dirname "$path")"
    curl -fsS --retry 3 -o "$WORK/photos/$path" "$SUPABASE_URL/storage/v1/object/public/menu-photos/$path"
  done < "$WORK/photo-paths.txt"
  echo "photos: $(find "$WORK/photos" -type f | wc -l) files" >&2
fi
(cd "$WORK" && { sha256sum public.dump auth_users.dump manifest.txt; find photos -type f -print0 | xargs -0 -r sha256sum; } > SHA256SUMS)

mkdir -p "$OUT_DIR"
tar -C "$WORK" -cf - public.dump auth_users.dump manifest.txt migration-version.txt created-at.txt SHA256SUMS photos \
  | "$AGE" -r "$AGE_RECIPIENT" -o "$OUT_DIR/jldh-$STAMP.tar.age"
echo "$OUT_DIR/jldh-$STAMP.tar.age"
