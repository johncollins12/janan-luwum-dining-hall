#!/usr/bin/env bash
# Starts the local disposable Postgres 16 cluster used for development and tests.
# Creates it on first use (trust auth on local sockets/loopback only: never expose it).
set -euo pipefail
PGBIN="${PGBIN:-/usr/lib/postgresql/16/bin}"
PGDATA_DIR="${PGDATA_DIR:-/tmp/pgdata}"
PGPORT="${PGPORT:-54329}"
# Already running (possibly started earlier by another user, e.g. with sudo in CI):
# nothing to do. Checked first, because a non-root user cannot read the data directory.
if psql -h /tmp -p "$PGPORT" -U postgres -Atc 'select 1' >/dev/null 2>&1; then
  psql -h /tmp -p "$PGPORT" -U postgres -Atc "select 'postgres up: ' || version()" | cut -c1-40
  exit 0
fi
if [ ! -f "$PGDATA_DIR/PG_VERSION" ]; then
  mkdir -p "$PGDATA_DIR" && chown postgres "$PGDATA_DIR"
  su postgres -c "$PGBIN/initdb -D $PGDATA_DIR -A trust -U postgres" >/dev/null
fi
rm -f "$PGDATA_DIR/postmaster.pid"
setsid su postgres -c "$PGBIN/pg_ctl -D $PGDATA_DIR -o '-p $PGPORT -k /tmp -c listen_addresses=127.0.0.1 -c max_connections=300' -l /tmp/pg.log start" </dev/null >/dev/null 2>&1
for _ in $(seq 1 30); do psql -h /tmp -p "$PGPORT" -U postgres -Atc 'select 1' >/dev/null 2>&1 && break; sleep 0.5; done
psql -h /tmp -p "$PGPORT" -U postgres -Atc "select 'postgres up: ' || version()" | cut -c1-40
