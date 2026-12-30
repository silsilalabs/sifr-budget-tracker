#!/usr/bin/env bash
# Restore a Sifr backup. Needs the private key (pasted when asked, or AGE_IDENTITY_FILE).
#
#   restore <backup|latest> --scratch
#       Load it into a new database on verify-db and keep it there to look at.
#       Touches nothing live. Safe.
#
#   restore <backup|latest> --tables public.qadr_transactions,public.qadr_accounts
#       Put those tables in TARGET_DB_URL back exactly as they were in the backup
#       (rows added or changed since then in those tables are replaced). For undoing a
#       bad SQL script. Other tables are left alone.
#
#   restore <backup|latest> --new-project
#       Full restore into a brand-new, empty Supabase project: TARGET_DB_URL, plus
#       TARGET_SUPABASE_URL and TARGET_SERVICE_ROLE_KEY for receipt files.
#
#   test-restore <backup|latest>
#       Decrypt, restore into a throwaway database, check row counts, delete it.
source /opt/sifr-backup/lib.sh

usage() { sed -n '2,20p' "$0" | sed 's/^# \{0,1\}//'; exit 2; }

confirm() {
  local url="$1" host
  host="$(sed -E 's#^[a-z]+://[^@]*@([^:/]+).*#\1#' <<<"$url")"
  echo "This writes to the database at $host ($2)." >&2
  local answer="${CONFIRM_HOST:-}"
  if [[ -z "$answer" ]]; then
    [[ -t 0 ]] || die "Run with -it to confirm (or set CONFIRM_HOST=$host)"
    read -rp "Type the host name to go ahead: " answer
  fi
  [[ "$answer" == "$host" ]] || die "Cancelled"
}

upload_storage() {
  local dir="$1" base="${TARGET_SUPABASE_URL:-}" key="${TARGET_SERVICE_ROLE_KEY:-}" n=0 bucket name mime
  [[ -s "$dir/storage_index.tsv" ]] || return 0
  [[ -n "$base" && -n "$key" ]] || { log "warning: TARGET_SUPABASE_URL / TARGET_SERVICE_ROLE_KEY not set, receipt files not uploaded"; return 0; }
  while IFS=$'\t' read -r bucket name mime; do
    curl -fsS --retry 3 -o /dev/null -X POST -H "x-upsert: true" -H "content-type: $mime" \
      -H "apikey: $key" -H "Authorization: Bearer $key" \
      --data-binary "@$dir/storage/$bucket/$name" \
      "${base%/}/storage/v1/object/$bucket/$(urlencode_path "$name")"
    n=$((n + 1))
  done < "$dir/storage_index.tsv"
  log "Uploaded $n receipt file(s)"
}

# Pull one table's COPY block out of data.sql.
copy_block() {
  local schema="${1%%.*}" table="${1#*.}"
  awk -v head="COPY \"$schema\".\"$table\" " '
    index($0, head) == 1 { on = 1 }
    on { print }
    on && $0 == "\\." { exit }
  ' "$2"
}

cmd="${1:-}"; file="${2:-}"; mode="${3:-}"; arg="${4:-}"
[[ -n "$cmd" && -n "$file" ]] || usage
[[ "$file" == latest ]] && file="$(latest_backup)"
[[ -n "$file" ]] || die "No backups found in $BACKUP_DIR"
trap 'rm -rf "${UNPACKED:-/nonexistent}"; [[ "${IDENTITY:-}" == /dev/shm/* ]] && rm -f "$IDENTITY"; true' EXIT
unpack "$file"

case "$cmd:$mode" in
  test-restore:)
    db="restoretest_$(date +%s)"
    restore_scratch "$UNPACKED" "$db" > /dev/null
    pq "$VERIFY_DB_URL" -c "drop database \"$db\" with (force)"
    log "Test restore OK: every table's row count matches the backup"
    ;;

  restore:--scratch)
    db="restore_$(basename "$file" .tar.age | tr -c 'a-zA-Z0-9_\n' '_')"
    restore_scratch "$UNPACKED" "$db" > /dev/null
    log "Restored into database $db on verify-db. Look at it with:"
    log "  docker compose exec verify-db psql -U supabase_admin -d $db"
    log "Remove it when done with:"
    log "  docker compose exec verify-db psql -U supabase_admin -c 'drop database \"$db\"'"
    ;;

  restore:--tables)
    : "${TARGET_DB_URL:?Set TARGET_DB_URL to the database to put the tables back into}"
    [[ -n "$arg" ]] || die "List the tables, e.g. --tables public.qadr_transactions"
    IFS=',' read -ra tables <<<"$arg"
    sql="$(mktemp -p "$UNPACKED")"
    {
      echo "SET session_replication_role = replica;"
      for t in "${tables[@]}"; do
        grep -q "^$t"$'\t' "$UNPACKED/row_counts.tsv" || die "$t is not in this backup"
        echo "DELETE FROM \"${t%%.*}\".\"${t#*.}\";"
      done
      for t in "${tables[@]}"; do copy_block "$t" "$UNPACKED/data.sql"; done
      # Foreign keys are off while loading (replica mode), so check every foreign key
      # into or out of these tables before committing. Rows elsewhere that point at a
      # row the backup doesn't have, or restored rows pointing at a row that's gone,
      # abort the whole restore.
      echo "SET session_replication_role = origin;"
      printf "SELECT pg_temp.sifr_check_fks(ARRAY[%s]::regclass[]);\n" \
        "$(printf "'\"%s\".\"%s\"'," $(for t in "${tables[@]}"; do echo "${t%%.*} ${t#*.}"; done) | sed 's/,$//')"
    } > "$sql.body"
    cat /opt/sifr-backup/check_fks.sql "$sql.body" > "$sql"
    confirm "$TARGET_DB_URL" "replace all rows of: ${tables[*]}"
    pq "$TARGET_DB_URL" --single-transaction -f "$sql"
    grep -E "^($(IFS='|'; echo "${tables[*]}"))"$'\t' "$UNPACKED/row_counts.tsv" > "$UNPACKED/row_counts.tsv.sel"
    mv "$UNPACKED/row_counts.tsv.sel" "$UNPACKED/row_counts.tsv"
    check_counts "$TARGET_DB_URL" "$UNPACKED" || die "Row counts differ after the restore"
    log "Tables restored and row counts match"
    ;;

  restore:--new-project)
    : "${TARGET_DB_URL:?Set TARGET_DB_URL to the session pooler URL of the new project}"
    existing="$(psql "$TARGET_DB_URL" -X -At -c "select count(*) from information_schema.tables where table_schema = 'public' and table_name like 'qadr_%'")"
    [[ "$existing" == 0 ]] || die "The target already has Sifr tables. --new-project only goes into an empty project (use --tables to fix a live one)"
    confirm "$TARGET_DB_URL" "full restore into an empty project"
    psql "$TARGET_DB_URL" -X -q -v ON_ERROR_STOP=1 --single-transaction \
      -f "$UNPACKED/roles.sql" -f "$UNPACKED/schema.sql" \
      -c 'SET session_replication_role = replica' -f "$UNPACKED/data.sql" \
      -c 'SET session_replication_role = origin' -f "$UNPACKED/customizations.sql"
    pq "$TARGET_DB_URL" --single-transaction -f "$UNPACKED/history_schema.sql" -f "$UNPACKED/history_data.sql"
    upload_storage "$UNPACKED"
    check_counts "$TARGET_DB_URL" "$UNPACKED" || die "Row counts differ after the restore"
    log "Database restored and every row count matches. Finish the steps in docs/backups.md (Edge Functions, secrets, auth settings, app keys)."
    ;;

  *) usage ;;
esac
