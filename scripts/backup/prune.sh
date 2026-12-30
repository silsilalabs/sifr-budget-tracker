#!/usr/bin/env bash
# Keep: every copy from the last KEEP_DAILY days, Sunday copies for KEEP_WEEKLY weeks,
# copies from the 1st of the month for KEEP_MONTHLY months. The newest 3 are never deleted.
source /opt/sifr-backup/lib.sh
KEEP_DAILY="${KEEP_DAILY:-14}" KEEP_WEEKLY="${KEEP_WEEKLY:-8}" KEEP_MONTHLY="${KEEP_MONTHLY:-12}"
now="$(date +%s)"
mapfile -t files < <(ls -1 "$BACKUP_DIR"/sifr-*.tar.age 2>/dev/null | sort -r)
for i in "${!files[@]}"; do
  (( i < 3 )) && continue
  f="${files[$i]}"; d="$(basename "$f" | sed -E 's/^sifr-([0-9]{4}-[0-9]{2}-[0-9]{2})_.*/\1/')"
  t="$(date -d "$d" +%s 2>/dev/null)" || continue
  age_days=$(( (now - t) / 86400 ))
  (( age_days < KEEP_DAILY )) && continue
  [[ "$(date -d "$d" +%u)" == 7 ]] && (( age_days < KEEP_WEEKLY * 7 )) && continue
  [[ "$(date -d "$d" +%d)" == 01 ]] && (( age_days < KEEP_MONTHLY * 31 )) && continue
  log "    removing $(basename "$f")"
  rm -f "$f" "$f.sha256" "$f.manifest.txt"
done
