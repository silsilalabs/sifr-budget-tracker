#!/usr/bin/env bash
# Shared helpers for the Sifr backup scripts. Sourced, not run.
set -Eeuo pipefail
umask 077
export PGOPTIONS="${PGOPTIONS:--c client_min_messages=warning}"

BACKUP_DIR="${BACKUP_DIR_IN_CONTAINER:-/backups}"
STATE_DIR="$BACKUP_DIR/.state"
mkdir -p "$STATE_DIR"

log() { printf '%s %s\n' "$(date '+%Y-%m-%d %H:%M:%S %Z')" "$*" >&2; }
die() { log "ERROR: $*"; exit 1; }

# Ping an optional uptime monitor (for example healthchecks.io). Only the event
# name is sent, never backup content or logs.
health() {
  [[ -n "${HEALTHCHECK_URL:-}" ]] || return 0
  local suffix=""
  case "$1" in start) suffix="/start" ;; fail) suffix="/fail" ;; esac
  curl -fsS -m 10 --retry 3 -o /dev/null "${HEALTHCHECK_URL%/}$suffix" || log "warning: health ping failed"
}

# Run one of the Supabase CLI's own pg_dump recipes (the same ones `supabase db dump`
# uses, see https://supabase.com/docs/guides/platform/migrating-within-supabase/backup-restore)
# with this image's pg_dump 17, so no Docker-in-Docker is needed.
supa_dump() {
  local url="$1"; shift
  local recipe
  recipe="$(supabase db dump --dry-run "$@" --remote="$url" 2>/dev/null)" \
    || die "supabase CLI could not build the dump command ($*)"
  bash -c "$recipe"
}

# psql with sane defaults. First argument is the connection URL.
pq() { local url="$1"; shift; psql "$url" -X -q -v ON_ERROR_STOP=1 "$@"; }

# Rows per table inside a COPY-style data dump: "schema.table<TAB>count".
copy_counts() {
  awk '
    /^COPY "[^"]+"\."[^"]+" .* FROM stdin;$/ {
      match($0, /^COPY "[^"]+"\."[^"]+"/); t = substr($0, 6, RLENGTH - 5); gsub(/"/, "", t); n = 0; inside = 1; next
    }
    inside && $0 == "\\." { print t "\t" n; inside = 0; next }
    inside { n++ }
  ' "$1" | sort
}

# Same table list, counted live in a database.
db_counts() {
  local url="$1" expected="$2" t
  local n
  while IFS=$'\t' read -r t _; do
    n="$(psql "$url" -X -At -v ON_ERROR_STOP=1 -c "select count(*) from \"${t%%.*}\".\"${t#*.}\"" 2>/dev/null)" || n="missing"
    printf '%s\t%s\n' "$t" "$n"
  done < "$expected" | sort
}

# Compare a backup's row counts with a database it was restored into.
check_counts() {
  local url="$1" dir="$2" actual
  actual="$(mktemp)"
  db_counts "$url" "$dir/row_counts.tsv" > "$actual"
  if ! diff -u "$dir/row_counts.tsv" "$actual" >&2; then
    rm -f "$actual"; return 1
  fi
  rm -f "$actual"
}

urlencode_path() {
  local s="$1" out="" c i
  for (( i = 0; i < ${#s}; i++ )); do
    c="${s:i:1}"
    case "$c" in [a-zA-Z0-9._~/-]) out+="$c" ;; *) out+="$(printf '%%%02X' "'$c")" ;; esac
  done
  printf '%s' "$out"
}

# Ask for the private key without echoing it, keep it in memory-backed /dev/shm only.
load_identity() {
  if [[ -n "${AGE_IDENTITY_FILE:-}" ]]; then
    [[ -r "$AGE_IDENTITY_FILE" ]] || die "AGE_IDENTITY_FILE=$AGE_IDENTITY_FILE is not readable"
    IDENTITY="$AGE_IDENTITY_FILE"; return
  fi
  [[ -t 0 ]] || die "Set AGE_IDENTITY_FILE or run with -it so the private key can be pasted"
  local key
  read -rsp "Paste the backup private key (starts with AGE-SECRET-KEY-): " key; echo >&2
  [[ "$key" == AGE-SECRET-KEY-* ]] || die "That doesn't look like an age private key"
  IDENTITY="$(mktemp -p /dev/shm)"
  printf '%s\n' "$key" > "$IDENTITY"
}

# Unpack an encrypted backup into a fresh temp dir (memory-backed when possible).
# Sets UNPACKED.
unpack() {
  local file="$1"
  [[ -f "$file" ]] || file="$BACKUP_DIR/$file"
  [[ -f "$file" ]] || die "No backup file $1"
  load_identity
  UNPACKED="$(mktemp -d -p "$BACKUP_DIR" .restore-XXXXXX)"
  age -d -i "$IDENTITY" "$file" | tar -x -C "$UNPACKED" || die "Could not decrypt $file (wrong key?)"
  (cd "$UNPACKED" && sha256sum -c --quiet SHA256SUMS) || die "Backup contents fail their checksums"
  log "Unpacked $(basename "$file"): $(grep '^created' "$UNPACKED/manifest.txt")"
}

latest_backup() { ls -1 "$BACKUP_DIR"/sifr-*.tar.age 2>/dev/null | sort | tail -1; }

# Restore a backup dir into a NEW database on the scratch Supabase Postgres
# (verify-db). Used every night to prove the dump restores, and by
# `restore --scratch` to look at an old copy without touching anything live.
# Every step is checked explicitly, because callers use it in `if`/`||`, where
# bash ignores `set -e`.
restore_scratch() {
  local dir="$1" db="$2" admin="${VERIFY_DB_URL:?VERIFY_DB_URL is not set}"
  local url="${admin%/*}/$db" ext schema list errors
  pq "$admin" -c "drop database if exists \"$db\" with (force)" -c "create database \"$db\"" || return 1

  # Extensions the live database had, in the same schemas.
  while IFS=$'\t' read -r ext schema; do
    [[ "$ext" == plpgsql ]] && continue
    pq "$url" -c "create schema if not exists \"$schema\"" \
              -c "create extension if not exists \"$ext\" with schema \"$schema\" cascade" 2>/dev/null || return 1
  done < "$dir/extensions.tsv"
  # A Supabase project always has this publication; a new scratch database doesn't.
  pq "$url" -c "create publication supabase_realtime" || return 1

  # Cluster roles are shared by every scratch database, so "already exists" is fine.
  errors="$(psql "$url" -X -q -f "$dir/roles.sql" 2>&1 | grep ERROR | grep -v 'already exists' || true)"
  [[ -z "$errors" ]] || { log "roles.sql: $errors"; return 1; }

  # Supabase-managed auth + storage schemas, which the platform normally creates.
  # Tables, keys and indexes first; triggers and policies (which call our own
  # functions) after our schema and data are in.
  list="$(mktemp)"
  pg_restore -l "$dir/managed_schema.dump" | grep -vE ' (TRIGGER|POLICY) ' > "$list.a"
  pg_restore -l "$dir/managed_schema.dump" | grep -E '^[0-9].* (TRIGGER|POLICY) ' > "$list.b" || true
  pg_restore --dbname="$url" --no-owner --no-acl --exit-on-error -L "$list.a" "$dir/managed_schema.dump" || return 1
  pq "$url" -f "$dir/schema.sql" || return 1
  pq "$url" --single-transaction -c 'SET session_replication_role = replica' -f "$dir/data.sql" || return 1
  if [[ -s "$list.b" ]]; then
    pg_restore --dbname="$url" --no-owner --no-acl --exit-on-error -L "$list.b" "$dir/managed_schema.dump" || return 1
  fi
  rm -f "$list" "$list.a" "$list.b"
  pq "$url" -f "$dir/history_schema.sql" -f "$dir/history_data.sql" || return 1
  check_counts "$url" "$dir" || return 1
  SCRATCH_URL="$url"
}
