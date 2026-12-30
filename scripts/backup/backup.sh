#!/usr/bin/env bash
# Take one encrypted Sifr backup:
#   1. dump roles, schema, data and migration history (Supabase CLI recipes),
#      plus the auth/storage schemas, our own triggers/policies on them, and receipt files
#   2. restore it into a throwaway database on verify-db and check every table's row count
#   3. encrypt it to the age public key (the private key is not on this machine)
#   4. prune old copies
# Plain files only exist in a temp folder during the run and are deleted after.
source /opt/sifr-backup/lib.sh

: "${SUPABASE_DB_URL:?Set SUPABASE_DB_URL in .env}"
: "${AGE_RECIPIENT:?Set AGE_RECIPIENT (the age public key) in .env}"
[[ "$AGE_RECIPIENT" == age1* ]] || die "AGE_RECIPIENT must be an age public key (age1...). Never put the private key here."

# One backup at a time, whether started by the schedule or by hand.
exec 9> "$STATE_DIR/backup.lock"
flock -n 9 || die "Another backup is running. Try again when it has finished."

STAMP="$(date +%Y-%m-%d_%H%M%S)"
OUT="$BACKUP_DIR/sifr-$STAMP.tar.age"
WORK="$(mktemp -d -p "$BACKUP_DIR" .work-XXXXXX)"
cleanup() {
  local status=$?
  rm -rf "$WORK" "$OUT.partial"
  if [[ -n "${VERIFY_DB_URL:-}" ]]; then
    psql "$VERIFY_DB_URL" -X -q -c "drop database if exists \"verify_$STAMP\" with (force)" 2>/dev/null || true
  fi
  if (( status != 0 )); then health fail; log "Backup $STAMP FAILED, nothing new was kept"; fi
}
trap cleanup EXIT
[[ ! -e "$OUT" ]] || die "$OUT already exists"

health start
log "Backup $STAMP starting"
DB="$SUPABASE_DB_URL"

log "1/6 roles, schema, data"
supa_dump "$DB" --role-only > "$WORK/roles.sql"
supa_dump "$DB" > "$WORK/schema.sql"
supa_dump "$DB" --data-only --use-copy -x storage.buckets_vectors -x storage.vector_indexes > "$WORK/data.sql"
supa_dump "$DB" -s supabase_migrations > "$WORK/history_schema.sql"
supa_dump "$DB" --data-only --use-copy -s supabase_migrations > "$WORK/history_data.sql"

log "2/6 auth, storage (and webhook) schemas and our triggers/policies on them"
pg_dump "$DB" --schema-only --schema=auth --schema=storage --schema=supabase_functions --format=custom --file="$WORK/managed_schema.dump"
pq "$DB" -At -F $'\t' -c "select e.extname, n.nspname from pg_extension e join pg_namespace n on n.oid = e.extnamespace order by 1" > "$WORK/extensions.tsv"
# Triggers on auth/storage tables that call our own functions (e.g. the household
# hand-over on auth.users), and RLS policies on auth/storage tables. A new Supabase
# project creates auth/storage itself, so these have to be re-added after a restore.
pq "$DB" -At -c "
  select replace(pg_get_triggerdef(t.oid), 'CREATE TRIGGER', 'CREATE OR REPLACE TRIGGER') || ';'
  from pg_trigger t
  join pg_class c on c.oid = t.tgrelid join pg_namespace n on n.oid = c.relnamespace
  join pg_proc p on p.oid = t.tgfoid join pg_namespace pn on pn.oid = p.pronamespace
  where n.nspname in ('auth', 'storage') and not t.tgisinternal and pn.nspname not in ('auth', 'storage')
  union all
  select format('drop policy if exists %I on %I.%I;', policyname, schemaname, tablename) || chr(10) ||
         format('create policy %I on %I.%I as %s for %s to %s', policyname, schemaname, tablename, permissive, cmd,
                (select string_agg(case when r = 'public' then 'public' else quote_ident(r) end, ', ') from unnest(roles) r)) ||
         coalesce(' using (' || qual || ')', '') || coalesce(' with check (' || with_check || ')', '') || ';'
  from pg_policies where schemaname in ('auth', 'storage')" > "$WORK/customizations.sql"

log "3/6 receipt files"
mkdir -p "$WORK/storage"
pq "$DB" -At -F $'\t' -c "select bucket_id, name, coalesce(metadata->>'mimetype', 'application/octet-stream') from storage.objects order by 1, 2" > "$WORK/storage_index.tsv"
n_files="$(wc -l < "$WORK/storage_index.tsv")"
if (( n_files > 0 )); then
  [[ -n "${SUPABASE_URL:-}" && -n "${SUPABASE_SERVICE_ROLE_KEY:-}" ]] \
    || die "$n_files storage files exist but SUPABASE_URL / SUPABASE_SERVICE_ROLE_KEY are not set, so they can't be copied"
  while IFS=$'\t' read -r bucket name _; do
    mkdir -p "$WORK/storage/$bucket/$(dirname "$name")"
    curl -fsS --retry 3 -o "$WORK/storage/$bucket/$name" \
      -H "apikey: $SUPABASE_SERVICE_ROLE_KEY" -H "Authorization: Bearer $SUPABASE_SERVICE_ROLE_KEY" \
      "${SUPABASE_URL%/}/storage/v1/object/authenticated/$bucket/$(urlencode_path "$name")"
  done < "$WORK/storage_index.tsv"
fi
log "    $n_files file(s)"

copy_counts "$WORK/data.sql" > "$WORK/row_counts.tsv"
[[ -s "$WORK/row_counts.tsv" ]] || die "The data dump has no tables in it"
{
  echo "created $(date -Is)"
  echo "source $(sed -E 's#^[a-z]+://([^:@/]+)(:[^@]*)?@#\1@#' <<<"$DB")"
  echo "server $(pq "$DB" -At -c 'show server_version')"
  echo "tables $(wc -l < "$WORK/row_counts.tsv")"
  echo "rows $(awk -F'\t' '{s += $2} END {print s}' "$WORK/row_counts.tsv")"
  echo "storage_files $n_files"
  echo "format sifr-backup/1"
} > "$WORK/manifest.txt"
(cd "$WORK" && find . -type f ! -name SHA256SUMS -print0 | sort -z | xargs -0 sha256sum > SHA256SUMS)

if [[ -n "${VERIFY_DB_URL:-}" ]]; then
  log "4/6 test restore into a scratch database"
  restore_scratch "$WORK" "verify_$STAMP" > /dev/null || die "Test restore failed or row counts differ, backup not kept"
  log "    restored $(grep '^tables' "$WORK/manifest.txt" | cut -d' ' -f2) tables, every row count matches"
else
  log "4/6 test restore SKIPPED (VERIFY_DB_URL not set)"
fi

log "5/6 encrypting"
tar -C "$WORK" -cf - . | age -r "$AGE_RECIPIENT" -o "$OUT.partial"
mv "$OUT.partial" "$OUT"
sha256sum "$OUT" | sed "s#  $BACKUP_DIR/#  #" > "$OUT.sha256"
cp "$WORK/manifest.txt" "$OUT.manifest.txt"   # counts only, no personal data
log "    $(basename "$OUT") $(du -h "$OUT" | cut -f1)"

log "6/6 pruning old copies"
/opt/sifr-backup/prune.sh

date -Is > "$STATE_DIR/last-success"
health ok
log "Backup $STAMP done"
