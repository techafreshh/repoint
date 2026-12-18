#!/usr/bin/env bash
# Retention for Repoint backups: newest N are daily, then one per ISO week up
# to M weeks. Each archive is deleted together with its .counts manifest.

# Prints YYYY-MM-DD for a backup: the date in its name (UTC), else its mtime.
backup_date_of() {
  local file="$1" base
  base=$(basename -- "$file")
  if [[ $base =~ (20[0-9]{2})-([0-9]{2})-([0-9]{2}) ]]; then
    printf '%s-%s-%s\n' "${BASH_REMATCH[1]}" "${BASH_REMATCH[2]}" "${BASH_REMATCH[3]}"
    return 0
  fi
  if [[ $base =~ (20[0-9]{2})([0-9]{2})([0-9]{2}) ]]; then
    printf '%s-%s-%s\n' "${BASH_REMATCH[1]}" "${BASH_REMATCH[2]}" "${BASH_REMATCH[3]}"
    return 0
  fi
  date -u -r "$file" +%Y-%m-%d 2>/dev/null ||
    date -u -d "@$(stat -c %Y -- "$file")" +%Y-%m-%d
}

# Keeps the newest daily_keep archives, then the newest archive of each of the
# next weekly_keep ISO weeks, and deletes everything else.
prune_backups() {
  local dir="$1" daily_keep="$2" weekly_keep="$3"
  local file date entry week
  local daily=0 weekly=0 deleted=0
  local -a entries=() sorted=()
  local -A seen_weeks=()

  for file in "$dir"/*.db.gz; do
    [[ -e $file ]] || continue
    date=$(backup_date_of "$file") || date="unknown"
    entries+=("$date"$'\t'"$file")
  done

  if (( ${#entries[@]} > 0 )); then
    mapfile -t sorted < <(printf '%s\n' "${entries[@]}" | sort -t $'\t' -k1,1r -k2,2r)
  fi

  for entry in "${sorted[@]}"; do
    date=${entry%%$'\t'*}
    file=${entry#*$'\t'}
    if (( daily < daily_keep )); then
      daily=$((daily + 1))
      continue
    fi
    week=$(date -u -d "$date" +%G-%V 2>/dev/null) || week=$date
    if [[ -z ${seen_weeks[$week]+x} ]] && (( weekly < weekly_keep )); then
      seen_weeks[$week]=1
      weekly=$((weekly + 1))
      continue
    fi
    rm -f -- "$file" "$file.counts"
    deleted=$((deleted + 1))
  done

  echo "retention: kept_daily=$daily kept_weekly=$weekly deleted=$deleted"
}
