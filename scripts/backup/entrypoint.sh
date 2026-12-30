#!/usr/bin/env bash
# Commands: schedule (default) | backup | status | keygen | restore ... | test-restore ...
source /opt/sifr-backup/lib.sh

BACKUP_TIME="${BACKUP_TIME:-03:00}"

seconds_until_next_run() {
  local next; next="$(date -d "today $BACKUP_TIME" +%s)"
  (( next <= $(date +%s) )) && next="$(date -d "tomorrow $BACKUP_TIME" +%s)"
  echo $(( next - $(date +%s) ))
}

# Backup with up to 3 tries, an hour apart.
run_with_retries() {
  local try
  for try in 1 2 3; do
    /opt/sifr-backup/backup.sh && return 0
    (( try < 3 )) && { log "Retrying in 1 hour (try $((try + 1)) of 3)"; sleep 3600; }
  done
  log "Backup failed 3 times. Next try at the usual time."
}

case "${1:-schedule}" in
  schedule)
    trap 'log "Stopping"; exit 0' TERM INT
    log "Sifr backups: every day at $BACKUP_TIME ($(date +%Z)), into $BACKUP_DIR"
    last="$(cat "$STATE_DIR/last-success" 2>/dev/null || true)"
    # Catch up when the machine was off or the last good backup is over a day old.
    if [[ -z "$last" ]] || (( $(date +%s) - $(date -d "$last" +%s) > 26 * 3600 )); then
      log "Last good backup: ${last:-never}. Running one now."
      run_with_retries
    fi
    while true; do
      wait_s="$(seconds_until_next_run)"
      log "Next backup in $((wait_s / 3600))h $(((wait_s % 3600) / 60))m"
      sleep "$wait_s" & wait $!
      run_with_retries
    done
    ;;
  backup) exec /opt/sifr-backup/backup.sh ;;
  restore|test-restore) exec /opt/sifr-backup/restore.sh "$@" ;;
  status)
    echo "Last good backup: $(cat "$STATE_DIR/last-success" 2>/dev/null || echo never)"
    echo "Copies kept:"
    for f in $(ls -1 "$BACKUP_DIR"/sifr-*.tar.age 2>/dev/null | sort); do
      printf '  %s  %6s  %s\n' "$(basename "$f")" "$(du -h "$f" | cut -f1)" \
        "$(grep -E '^(rows|storage_files)' "$f.manifest.txt" 2>/dev/null | tr '\n' ' ')"
    done
    ;;
  keygen)
    key="$(age-keygen 2>/dev/null)"
    cat <<MSG

A new backup key pair. Nothing was saved to disk.

1. Save this PRIVATE key somewhere safe that is NOT this mini PC (a password
   manager, plus a printed copy or USB stick). Without it the backups can't be
   opened, and anyone with it can read them.

$(grep '^AGE-SECRET-KEY-' <<<"$key")

2. Put this PUBLIC key in .env as AGE_RECIPIENT:

AGE_RECIPIENT=$(grep -o 'age1[0-9a-z]*' <<<"$key")

MSG
    ;;
  *) exec "$@" ;;
esac
