#!/usr/bin/env bash
# Downloads the pinned local-stack and tooling binaries into dev/bin and verifies each
# archive against a recorded SHA-256 before unpacking. Used locally and in CI.
set -euo pipefail
ROOT="$(cd "$(dirname "$0")/../.." && pwd)"; BIN="$ROOT/dev/bin"; mkdir -p "$BIN"
TMP="$(mktemp -d)"; trap 'rm -rf "$TMP"' EXIT
fetch() { # name url sha256
  curl -fsSL --retry 3 -o "$TMP/$1" "$2"
  echo "$3  $TMP/$1" | sha256sum -c --quiet - || { echo "checksum mismatch for $1" >&2; exit 1; }
}
fetch postgrest.tar.xz https://github.com/PostgREST/postgrest/releases/download/v12.2.3/postgrest-v12.2.3-linux-static-x64.tar.xz \
  9f71269e61ac3a940281e93ff415760f5957e430e475ba4c3889f3ede7d5527c
fetch auth.tar.gz https://github.com/supabase/auth/releases/download/v2.164.0/auth-v2.164.0-x86.tar.gz \
  d6cb2e7a2aa375dba2cd944b5a004d4c74b6894a3047a0c0dce3dbee9945e4a0
fetch age.tar.gz https://github.com/FiloSottile/age/releases/download/v1.2.1/age-v1.2.1-linux-amd64.tar.gz \
  7df45a6cc87d4da11cc03a539a7470c15b1041ab2b396af088fe9990f7c79d50
fetch gitleaks.tar.gz https://github.com/gitleaks/gitleaks/releases/download/v8.21.2/gitleaks_8.21.2_linux_x64.tar.gz \
  5bc41815076e6ed6ef8fbecc9d9b75bcae31f39029ceb55da08086315316e3ba
tar -xJf "$TMP/postgrest.tar.xz" -C "$BIN" postgrest
tar -xzf "$TMP/auth.tar.gz" -C "$TMP" && cp "$TMP/auth" "$BIN/auth" && rm -rf "$BIN/auth-migrations" && cp -r "$TMP/migrations" "$BIN/auth-migrations"
tar -xzf "$TMP/age.tar.gz" -C "$TMP" && cp "$TMP/age/age" "$TMP/age/age-keygen" "$BIN/"
tar -xzf "$TMP/gitleaks.tar.gz" -C "$BIN" gitleaks
echo "binaries ready in dev/bin"
