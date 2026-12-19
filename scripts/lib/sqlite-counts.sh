#!/usr/bin/env bash
# Read-only SQLite inspection shared by the operator backup/restore scripts.
# These scripts must work when the app cannot boot, so they use Node's built-in
# SQLite instead of the app's better-sqlite3 dependency; src/ is not involved.

# node:sqlite ships with Node 22, but sqlite.backup() (used by backup.sh) only
# arrived in 22.16. One preflight serves both scripts, so it enforces the
# higher floor instead of letting an operator pass a lower check and fail
# later inside the backup.
SQLITE_MIN_NODE="22.16"

# The module is still marked experimental, and its warning would pollute the
# machine-readable output.
SQLITE_NODE_FLAGS=(--disable-warning=ExperimentalWarning)

# Succeeds when `node --version` is at least the "major.minor" floor in $1.
# The comparison stays in bash, next to the message it produces, so a test can
# shim `node --version` without a second Node.js runtime.
node_at_least() {
  local floor=$1 floor_major=${1%%.*} floor_minor=${1#*.} version major minor
  version=$(node --version 2>/dev/null) || return 1
  version=${version#v}
  major=${version%%.*}
  minor=${version#*.}
  minor=${minor%%.*}
  [[ $major =~ ^[0-9]+$ && $minor =~ ^[0-9]+$ ]] || return 1
  ((major > floor_major || (major == floor_major && minor >= floor_minor)))
}

require_sqlite_runtime() {
  local found
  if ! command -v node >/dev/null 2>&1; then
    echo "error: node is required (Node.js >= $SQLITE_MIN_NODE with node:sqlite)" >&2
    return 1
  fi
  found=$(node --version 2>/dev/null) || found="unknown"
  if ! node_at_least "$SQLITE_MIN_NODE" ||
    ! node "${SQLITE_NODE_FLAGS[@]}" -e '
      const { DatabaseSync } = require("node:sqlite");
      process.exit(typeof DatabaseSync === "function" ? 0 : 1);
    ' >/dev/null 2>&1; then
    echo "error: node:sqlite requires Node.js >= $SQLITE_MIN_NODE (found $found)" >&2
    return 1
  fi
}

# Prints the first column of the first row of a single read-only query.
sqlite_scalar() {
  local db="$1" sql="$2"
  node "${SQLITE_NODE_FLAGS[@]}" - "$db" "$sql" <<'NODE'
const { DatabaseSync } = require('node:sqlite');
const [dbPath, sql] = process.argv.slice(2);
let db;
try {
  db = new DatabaseSync(dbPath, { readOnly: true });
  const row = db.prepare(sql).get();
  if (row === undefined) process.exit(2);
  process.stdout.write(`${Object.values(row)[0]}\n`);
} catch (error) {
  console.error(`error: ${error.message}`);
  process.exit(1);
} finally {
  db?.close();
}
NODE
}

# The table name is interpolated, so it is whitelisted instead of escaped.
sqlite_count() {
  local db="$1" table="$2"
  case "$table" in
    links | hits) ;;
    *)
      echo "error: unknown table: $table" >&2
      return 2
      ;;
  esac
  sqlite_scalar "$db" "SELECT COUNT(*) FROM $table"
}

# Prints links=<n> and hits=<n> from one consistent read-only connection.
sqlite_counts() {
  local db="$1"
  node "${SQLITE_NODE_FLAGS[@]}" - "$db" <<'NODE'
const { DatabaseSync } = require('node:sqlite');
const dbPath = process.argv[2];
let db;
try {
  db = new DatabaseSync(dbPath, { readOnly: true });
  const links = db.prepare('SELECT COUNT(*) AS n FROM links').get().n;
  const hits = db.prepare('SELECT COUNT(*) AS n FROM hits').get().n;
  console.log(`links=${links}`);
  console.log(`hits=${hits}`);
} catch (error) {
  console.error(`error: ${error.message}`);
  process.exit(1);
} finally {
  db?.close();
}
NODE
}

# Fails unless PRAGMA integrity_check reports exactly "ok".
sqlite_integrity_check() {
  local db="$1" result
  result=$(node "${SQLITE_NODE_FLAGS[@]}" - "$db" <<'NODE'
const { DatabaseSync } = require('node:sqlite');
let db;
try {
  db = new DatabaseSync(process.argv[2], { readOnly: true });
  console.log(db.prepare('PRAGMA integrity_check').all().map((row) => Object.values(row)[0]).join('\n'));
} catch (error) {
  console.error(`error: ${error.message}`);
  process.exit(1);
} finally {
  db?.close();
}
NODE
  ) || return 1
  if [[ "$result" != "ok" ]]; then
    echo "error: integrity check failed: ${result:-no result}" >&2
    return 1
  fi
}

# Fails when the file is not a Repoint database (the two tables backup counts).
sqlite_require_repoint_schema() {
  local db="$1" missing
  missing=$(node "${SQLITE_NODE_FLAGS[@]}" - "$db" <<'NODE'
const { DatabaseSync } = require('node:sqlite');
let db;
try {
  db = new DatabaseSync(process.argv[2], { readOnly: true });
  const required = ['links', 'hits'];
  const present = new Set(
    db
      .prepare("SELECT name FROM sqlite_master WHERE type = 'table' AND name IN ('links', 'hits')")
      .all()
      .map((row) => row.name),
  );
  process.stdout.write(required.filter((name) => !present.has(name)).join(', '));
} catch (error) {
  console.error(`error: ${error.message}`);
  process.exit(1);
} finally {
  db?.close();
}
NODE
  ) || return 1
  if [[ -n "$missing" ]]; then
    echo "error: not a Repoint database: missing table(s): $missing" >&2
    return 1
  fi
}
