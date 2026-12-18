#!/usr/bin/env bash
# Online SQLite backup for Repoint: consistent snapshot, gzip, count manifest,
# then daily/weekly retention. Runs on the host (or a one-off container) and
# never stores anything inside the app_data volume.
set -euo pipefail

SCRIPT_DIR=$(cd -- "$(dirname -- "${BASH_SOURCE[0]}")" && pwd)
REPO_ROOT=$(dirname -- "$SCRIPT_DIR")
# shellcheck source=lib/sqlite-counts.sh
source "$SCRIPT_DIR/lib/sqlite-counts.sh"
# shellcheck source=lib/backup-retention.sh
source "$SCRIPT_DIR/lib/backup-retention.sh"

USAGE=$(cat <<'EOF'
Usage: scripts/backup.sh [options]

Creates an online SQLite backup of DATABASE_PATH, gzips it into BACKUP_DIR and
prunes old backups (14 daily + 8 weekly by default).

Options:
  --database PATH    SQLite database to back up (default: $DATABASE_PATH)
  --backup-dir DIR   Host directory outside the app data volume
                     (default: $BACKUP_DIR or <repo>/backups)
  --retention-only   Only prune existing backups; no database needed
  -h, --help         Show this help

Environment: DATABASE_PATH, BACKUP_DIR, BACKUP_DAILY_KEEP (14),
             BACKUP_WEEKLY_KEEP (8)
EOF
)

die() {
  echo "error: $*" >&2
  exit 1
}

DATABASE_PATH=${DATABASE_PATH:-}
BACKUP_DIR=${BACKUP_DIR:-$REPO_ROOT/backups}
BACKUP_DAILY_KEEP=${BACKUP_DAILY_KEEP:-14}
BACKUP_WEEKLY_KEEP=${BACKUP_WEEKLY_KEEP:-8}
RETENTION_ONLY=0

while (( $# > 0 )); do
  case "$1" in
    --database)
      (( $# >= 2 )) || die "--database requires a path"
      DATABASE_PATH=$2
      shift 2
      ;;
    --backup-dir)
      (( $# >= 2 )) || die "--backup-dir requires a path"
      BACKUP_DIR=$2
      shift 2
      ;;
    --retention-only)
      RETENTION_ONLY=1
      shift
      ;;
    -h | --help)
      printf '%s\n' "$USAGE"
      exit 0
      ;;
    *) die "unknown argument: $1 (try --help)" ;;
  esac
done

[[ $BACKUP_DAILY_KEEP =~ ^[0-9]+$ ]] || die "BACKUP_DAILY_KEEP must be a non-negative integer"
[[ $BACKUP_WEEKLY_KEEP =~ ^[0-9]+$ ]] || die "BACKUP_WEEKLY_KEEP must be a non-negative integer"

mkdir -p -- "$BACKUP_DIR" || die "cannot create backup directory: $BACKUP_DIR"
BACKUP_DIR=$(cd -- "$BACKUP_DIR" && pwd -P) || die "cannot resolve backup directory"

if (( RETENTION_ONLY )); then
  prune_backups "$BACKUP_DIR" "$BACKUP_DAILY_KEEP" "$BACKUP_WEEKLY_KEEP"
  exit 0
fi

require_sqlite_runtime || exit 1
[[ -n $DATABASE_PATH ]] || die "DATABASE_PATH is required (set it or pass --database PATH)"
[[ -f $DATABASE_PATH ]] || die "database not found: $DATABASE_PATH"

DATABASE_DIR=$(cd -- "$(dirname -- "$DATABASE_PATH")" && pwd -P) || die "cannot resolve database directory"
case "$BACKUP_DIR/" in
  "$DATABASE_DIR/"*)
    die "BACKUP_DIR must be outside the database directory ($DATABASE_DIR): $BACKUP_DIR"
    ;;
esac

# One backup at a time per directory; the lock is the directory fd itself.
if command -v flock >/dev/null 2>&1; then
  exec 9<"$BACKUP_DIR"
  flock -n 9 || die "another backup is already running in $BACKUP_DIR"
fi

TMP_DB=$(mktemp "$BACKUP_DIR/.backup-db.XXXXXX") || die "cannot create a temporary file in $BACKUP_DIR"
TMP_GZ=$(mktemp "$BACKUP_DIR/.backup-gz.XXXXXX") || die "cannot create a temporary file in $BACKUP_DIR"
TMP_MANIFEST=""
cleanup() {
  rm -f -- "${TMP_DB:-}" "${TMP_GZ:-}" "${TMP_MANIFEST:-}" || true
  if [[ -n ${TMP_DB:-} ]]; then
    rm -f -- "$TMP_DB-wal" "$TMP_DB-shm" || true
  fi
}
trap cleanup EXIT

node "${SQLITE_NODE_FLAGS[@]}" - "$DATABASE_PATH" "$TMP_DB" <<'NODE' || die "online backup failed"
const { backup, DatabaseSync } = require('node:sqlite');
const [source, destination] = process.argv.slice(2);

(async () => {
  if (typeof backup !== 'function') {
    console.error('error: this Node.js has no node:sqlite backup(); Node.js >= 22.16 is required');
    process.exit(1);
  }
  const db = new DatabaseSync(source, { timeout: 5000 });
  try {
    await backup(db, destination);
  } finally {
    db.close();
  }
})().catch((error) => {
  console.error(`error: ${error.message}`);
  process.exit(1);
});
NODE

sqlite_integrity_check "$TMP_DB" || die "backup failed its integrity check"
COUNTS=$(sqlite_counts "$TMP_DB") || die "cannot count the backup rows"
LINKS=$(printf '%s\n' "$COUNTS" | sed -n 's/^links=//p')
HITS=$(printf '%s\n' "$COUNTS" | sed -n 's/^hits=//p')
[[ $LINKS =~ ^[0-9]+$ && $HITS =~ ^[0-9]+$ ]] || die "cannot read link and hit counts from the backup"

gzip -c -- "$TMP_DB" >"$TMP_GZ" || die "cannot gzip the backup"
gzip -t -- "$TMP_GZ" || die "gzip verification failed"

TIMESTAMP=$(date -u +%Y%m%dT%H%M%S%NZ)
BACKUP_FILE="$BACKUP_DIR/repoint-$TIMESTAMP.db.gz"
[[ ! -e $BACKUP_FILE ]] || die "backup already exists: $BACKUP_FILE"
mv -- "$TMP_GZ" "$BACKUP_FILE"
TMP_GZ=""

# The manifest records the counts of the completed backup, never the live
# database: an older backup legitimately has fewer rows than production.
TMP_MANIFEST=$(mktemp "$BACKUP_DIR/.backup-counts.XXXXXX") || die "cannot create a temporary manifest"
printf 'links=%s\nhits=%s\n' "$LINKS" "$HITS" >"$TMP_MANIFEST"
mv -- "$TMP_MANIFEST" "$BACKUP_FILE.counts"
TMP_MANIFEST=""

echo "backup_file=$BACKUP_FILE"
echo "links=$LINKS"
echo "hits=$HITS"
prune_backups "$BACKUP_DIR" "$BACKUP_DAILY_KEEP" "$BACKUP_WEEKLY_KEEP"
