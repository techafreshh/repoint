#!/usr/bin/env bash
# Restore a Repoint backup. It is always staged and verified on a scratch
# database first; production is only replaced after that succeeds.
set -euo pipefail

SCRIPT_DIR=$(cd -- "$(dirname -- "${BASH_SOURCE[0]}")" && pwd)
REPO_ROOT=$(dirname -- "$SCRIPT_DIR")
# shellcheck source=lib/sqlite-counts.sh
source "$SCRIPT_DIR/lib/sqlite-counts.sh"

USAGE=$(cat <<'EOF'
Usage: scripts/restore.sh [options]

Restores a gzipped SQLite backup. Without --scratch the stack must be stopped
and the verified database replaces DATABASE_PATH.

Options:
  --scratch             Only restore into the scratch directory and stop
  --backup FILE         Backup to restore (default: newest *.db.gz in BACKUP_DIR)
  --database PATH       Production database to replace (default: $DATABASE_PATH)
  --scratch-dir DIR     Scratch directory (default: $SCRATCH_DIR or $BACKUP_DIR/scratch)
  --force               Skip the "docker compose stack is stopped" check
  -h, --help            Show this help

Environment: DATABASE_PATH, BACKUP_DIR, BACKUP_FILE, SCRATCH_DIR
EOF
)

die() {
  echo "error: $*" >&2
  exit 1
}

DATABASE_PATH=${DATABASE_PATH:-}
BACKUP_DIR=${BACKUP_DIR:-$REPO_ROOT/backups}
BACKUP_FILE=${BACKUP_FILE:-}
SCRATCH_DIR=${SCRATCH_DIR:-}
MODE=production
FORCE=0

while (( $# > 0 )); do
  case "$1" in
    --scratch)
      MODE=scratch
      shift
      ;;
    --backup)
      (( $# >= 2 )) || die "--backup requires a file"
      BACKUP_FILE=$2
      shift 2
      ;;
    --database)
      (( $# >= 2 )) || die "--database requires a path"
      DATABASE_PATH=$2
      shift 2
      ;;
    --scratch-dir)
      (( $# >= 2 )) || die "--scratch-dir requires a path"
      SCRATCH_DIR=$2
      shift 2
      ;;
    --force)
      FORCE=1
      shift
      ;;
    -h | --help)
      printf '%s\n' "$USAGE"
      exit 0
      ;;
    *) die "unknown argument: $1 (try --help)" ;;
  esac
done

SCRATCH_DIR=${SCRATCH_DIR:-$BACKUP_DIR/scratch}

require_sqlite_runtime || exit 1

if [[ -z $BACKUP_FILE ]]; then
  candidates=("$BACKUP_DIR"/*.db.gz)
  (( ${#candidates[@]} > 0 )) && [[ -e ${candidates[0]} ]] ||
    die "no backup found in $BACKUP_DIR (pass --backup FILE)"
  mapfile -t newest_first < <(ls -1t -- "${candidates[@]}")
  BACKUP_FILE=${newest_first[0]}
fi
[[ -f $BACKUP_FILE ]] || die "backup not found: $BACKUP_FILE"

# The scratch database is a copy of production data, so it must never land in
# the app_data volume next to the live database.
if [[ -n $DATABASE_PATH ]]; then
  DATABASE_DIR=$(realpath -m -- "$(dirname -- "$DATABASE_PATH")")
  SCRATCH_ABS=$(realpath -m -- "$SCRATCH_DIR")
  case "$SCRATCH_ABS/" in
    "$DATABASE_DIR/"*)
      die "SCRATCH_DIR must be outside the database directory ($DATABASE_DIR): $SCRATCH_DIR"
      ;;
  esac
fi

WORK_DIR=$(mktemp -d)
cleanup() {
  rm -rf -- "${WORK_DIR:-}" || true
}
trap cleanup EXIT
RESTORED_DB="$WORK_DIR/restored.db"

gzip -dc -- "$BACKUP_FILE" >"$RESTORED_DB" || die "cannot decompress $BACKUP_FILE"
[[ -s $RESTORED_DB ]] || die "backup is empty: $BACKUP_FILE"

sqlite_integrity_check "$RESTORED_DB" || die "backup failed its integrity check"
sqlite_require_repoint_schema "$RESTORED_DB" || exit 1

RESTORED_COUNTS=$(sqlite_counts "$RESTORED_DB") || die "cannot count the restored rows"
RESTORED_LINKS=$(printf '%s\n' "$RESTORED_COUNTS" | sed -n 's/^links=//p')
RESTORED_HITS=$(printf '%s\n' "$RESTORED_COUNTS" | sed -n 's/^hits=//p')
[[ $RESTORED_LINKS =~ ^[0-9]+$ && $RESTORED_HITS =~ ^[0-9]+$ ]] ||
  die "cannot read link and hit counts from the backup"

MANIFEST="$BACKUP_FILE.counts"
if [[ -f $MANIFEST ]]; then
  MANIFEST_LINKS=$(awk -F= '$1 == "links" { print $2; exit }' "$MANIFEST")
  MANIFEST_HITS=$(awk -F= '$1 == "hits" { print $2; exit }' "$MANIFEST")
  [[ $MANIFEST_LINKS =~ ^[0-9]+$ && $MANIFEST_HITS =~ ^[0-9]+$ ]] ||
    die "invalid count manifest: $MANIFEST"
  if [[ $RESTORED_LINKS != "$MANIFEST_LINKS" || $RESTORED_HITS != "$MANIFEST_HITS" ]]; then
    die "count mismatch: restored links=$RESTORED_LINKS hits=$RESTORED_HITS, manifest links=$MANIFEST_LINKS hits=$MANIFEST_HITS"
  fi
fi

mkdir -p -- "$SCRATCH_DIR" || die "cannot create scratch directory: $SCRATCH_DIR"
SCRATCH_DB="$SCRATCH_DIR/repoint.db"
SCRATCH_TMP="$SCRATCH_DIR/.repoint-restore.$$"
rm -f -- "$SCRATCH_DB-wal" "$SCRATCH_DB-shm"
cp -- "$RESTORED_DB" "$SCRATCH_TMP" || die "cannot write the scratch database"
mv -f -- "$SCRATCH_TMP" "$SCRATCH_DB"

SCRATCH_COUNTS=$(sqlite_counts "$SCRATCH_DB") || die "cannot count the scratch database"
SCRATCH_LINKS=$(printf '%s\n' "$SCRATCH_COUNTS" | sed -n 's/^links=//p')
SCRATCH_HITS=$(printf '%s\n' "$SCRATCH_COUNTS" | sed -n 's/^hits=//p')
[[ $SCRATCH_LINKS == "$RESTORED_LINKS" && $SCRATCH_HITS == "$RESTORED_HITS" ]] ||
  die "scratch count mismatch: links=$SCRATCH_LINKS hits=$SCRATCH_HITS"

echo "scratch_database=$SCRATCH_DB"
echo "links=$SCRATCH_LINKS"
echo "hits=$SCRATCH_HITS"

if [[ $MODE == scratch ]]; then
  exit 0
fi

[[ -n $DATABASE_PATH ]] ||
  die "DATABASE_PATH is required to restore into production (or pass --database PATH)"

assert_stack_stopped() {
  (( FORCE )) && return 0
  command -v docker >/dev/null 2>&1 || return 0
  local running
  # No daemon (or no compose project) means nothing this check can inspect;
  # the operator is still protected by the explicit --force requirement.
  if ! running=$(cd -- "$REPO_ROOT" && docker compose ps --status running --quiet 2>/dev/null); then
    return 0
  fi
  [[ -z $running ]] ||
    die "the stack is running; stop it first (docker compose down) or pass --force"
}

assert_stack_stopped

DATABASE_PATH_DIR=$(dirname -- "$DATABASE_PATH")
mkdir -p -- "$DATABASE_PATH_DIR" || die "cannot create database directory: $DATABASE_PATH_DIR"

TIMESTAMP=$(date -u +%Y%m%dT%H%M%S%NZ)
PRE_RESTORE="$DATABASE_PATH.pre-restore.$TIMESTAMP.$$"
if [[ -f $DATABASE_PATH ]]; then
  if ! node "${SQLITE_NODE_FLAGS[@]}" - "$DATABASE_PATH" <<'NODE'
const { DatabaseSync } = require('node:sqlite');
const db = new DatabaseSync(process.argv[2]);
try {
  db.exec('PRAGMA wal_checkpoint(TRUNCATE)');
} finally {
  db.close();
}
NODE
  then
    echo "warning: could not checkpoint $DATABASE_PATH; preserving it as-is" >&2
  fi
  cp -p -- "$DATABASE_PATH" "$PRE_RESTORE" || die "cannot copy the current database"
  if [[ -f $DATABASE_PATH-wal ]]; then
    cp -p -- "$DATABASE_PATH-wal" "$PRE_RESTORE-wal" 2>/dev/null || true
  fi
  if [[ -f $DATABASE_PATH-shm ]]; then
    cp -p -- "$DATABASE_PATH-shm" "$PRE_RESTORE-shm" 2>/dev/null || true
  fi
  echo "previous_database=$PRE_RESTORE"
fi

TARGET_TMP="$DATABASE_PATH.restore.$TIMESTAMP.$$"
cp -- "$SCRATCH_DB" "$TARGET_TMP" || die "cannot write the restored database"
if [[ -f $DATABASE_PATH ]]; then
  chmod --reference="$DATABASE_PATH" "$TARGET_TMP" 2>/dev/null || true
  chown --reference="$DATABASE_PATH" "$TARGET_TMP" 2>/dev/null || true
fi
# A stale WAL from the old database must never be replayed onto the new one.
rm -f -- "$DATABASE_PATH-wal" "$DATABASE_PATH-shm"
mv -f -- "$TARGET_TMP" "$DATABASE_PATH"

RESTORED_PROD_COUNTS=$(sqlite_counts "$DATABASE_PATH") || die "cannot count the restored database"
rm -f -- "$DATABASE_PATH-wal" "$DATABASE_PATH-shm"
echo "restored_database=$DATABASE_PATH"
printf '%s\n' "$RESTORED_PROD_COUNTS"
