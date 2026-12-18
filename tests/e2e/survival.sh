#!/usr/bin/env bash
# Survival check for the Compose deployment: proves that links and hits survive
# a container restart, a down/up cycle, a rebuild redeploy and (opt-in) a Docker
# daemon restart, and records before/after counts as evidence.
#
# It runs against an isolated Compose project (its own name, network and named
# volume) and starts only the `app` service, so it can never touch production
# data and never binds Caddy's ports. Each executed step logs exactly
# `BEFORE links=1 hits=3` and `AFTER links=1 hits=3`.
set -euo pipefail

SCRIPT_DIR=$(cd -- "$(dirname -- "${BASH_SOURCE[0]}")" && pwd)
REPO_ROOT=$(cd -- "$SCRIPT_DIR/../.." && pwd)
cd -- "$REPO_ROOT"

PROJECT=${SURVIVAL_PROJECT:-repoint-survival}
SLUG=${SURVIVAL_SLUG:-survival-check}
EXPECTED_LINKS=1
EXPECTED_HITS=3
SETTLE_ATTEMPTS=${SURVIVAL_SETTLE_ATTEMPTS:-60}
EXPECTED_COUNTS="links=$EXPECTED_LINKS hits=$EXPECTED_HITS"
EVIDENCE_FILE=${SURVIVAL_EVIDENCE:-$REPO_ROOT/docs/evidence/survival-$(date -u +%Y%m%dT%H%M%SZ).log}

USAGE=$(cat <<'EOF'
Usage: tests/e2e/survival.sh

Seeds one link and three hits in an isolated Compose stack, then verifies the
counts survive `docker compose restart`, `down` + `up -d`, `up -d --build` and,
when the host allows it, `systemctl restart docker`. BEFORE/AFTER counts are
written to docs/evidence/survival-<timestamp>.log.

Options:
  -h, --help  Show this help

Environment:
  SURVIVAL_PROJECT          Compose project name (default: repoint-survival)
  SURVIVAL_SLUG             Slug of the seeded link (default: survival-check)
  SURVIVAL_KEEP_STACK=1     Keep the isolated stack after the run for debugging
  SURVIVAL_DAEMON_RESTART=1 Also restart the Docker daemon (systemd + root/sudo)
  SURVIVAL_SETTLE_ATTEMPTS   Poll attempts before giving up (default: 60)
  SURVIVAL_EVIDENCE         Evidence log path
                            (default: docs/evidence/survival-<timestamp>.log)
EOF
)

while (( $# > 0 )); do
  case "$1" in
    -h | --help)
      printf '%s\n' "$USAGE"
      exit 0
      ;;
    *)
      printf 'error: unknown argument: %s (try --help)\n' "$1" >&2
      exit 2
      ;;
  esac
done

# Disposable stack values: fixed for the throwaway project, never production
# secrets, and never read from a host .env (the run uses --env-file /dev/null).
export SESSION_SECRET=survival-check-session-secret
export IP_HASH_SECRET=survival-check-ip-hash-secret
export BASE_URL=http://localhost:3000

COMPOSE=(docker compose --env-file /dev/null -p "$PROJECT" -f "$REPO_ROOT/docker-compose.yml")
compose() { "${COMPOSE[@]}" "$@"; }

mkdir -p -- "$(dirname -- "$EVIDENCE_FILE")"
: >"$EVIDENCE_FILE"

log() { printf '%s\n' "$*" | tee -a "$EVIDENCE_FILE"; }
die() {
  log "FAIL $*"
  exit 1
}

cleanup() {
  local status=$?
  if [[ ${SURVIVAL_KEEP_STACK:-0} != 1 ]]; then
    compose down --volumes --remove-orphans >/dev/null 2>&1 || true
  fi
  exit "$status"
}
trap cleanup EXIT
trap 'exit 130' INT
trap 'exit 143' TERM

log "# repoint survival check"
log "timestamp=$(date -u +%Y-%m-%dT%H:%M:%SZ)"
log "project=$PROJECT slug=$SLUG"
log "evidence=$EVIDENCE_FILE"

require_docker() {
  command -v docker >/dev/null 2>&1 || die "docker is required"
  docker compose version >/dev/null 2>&1 || die "docker compose v2 is required"
  docker info >/dev/null 2>&1 || die "the Docker daemon is not reachable"
}

wait_for_daemon() {
  local attempt=0
  while (( attempt < SETTLE_ATTEMPTS )); do
    if docker info >/dev/null 2>&1; then
      return 0
    fi
    attempt=$((attempt + 1))
    sleep 1
  done
  die "the Docker daemon did not come back after $SETTLE_ATTEMPTS attempts"
}

wait_for_app() {
  local attempt=0
  while (( attempt < SETTLE_ATTEMPTS )); do
    if compose exec -T app node --input-type=module -e '
      const response = await fetch("http://127.0.0.1:3000/healthz");
      process.exit(response.status === 200 ? 0 : 1);
    ' >/dev/null 2>&1; then
      return 0
    fi
    attempt=$((attempt + 1))
    sleep 2
  done
  die "the app did not answer /healthz after $((SETTLE_ATTEMPTS * 2))s"
}

# Counts come from the app container: it owns the database and the Node runtime,
# so the host needs only Docker. The connection is read-only.
counts() {
  compose exec -T app node --disable-warning=ExperimentalWarning --input-type=module <<'NODE'
import { DatabaseSync } from 'node:sqlite';
let db;
try {
  db = new DatabaseSync(process.env.DATABASE_PATH, { readOnly: true });
  const links = db.prepare('SELECT COUNT(*) AS n FROM links').get().n;
  const hits = db.prepare('SELECT COUNT(*) AS n FROM hits').get().n;
  console.log(`links=${links} hits=${hits}`);
} catch (error) {
  console.error(error.message);
  process.exit(1);
} finally {
  db?.close();
}
NODE
}

wait_for_counts() {
  local expected="$1" attempt=0 out=""
  while (( attempt < SETTLE_ATTEMPTS )); do
    if out=$(counts 2>/dev/null) && [[ $out == "$expected" ]]; then
      return 0
    fi
    attempt=$((attempt + 1))
    sleep 1
  done
  die "expected $expected, last counts: ${out:-unavailable}"
}

# The link row is seeded directly because the unattended stack has no GitHub
# OAuth session; the hits below still go through the real public redirect.
seed_link() {
  log "RUN seed one link ($SLUG)"
  compose exec -T -e SURVIVAL_SLUG="$SLUG" app node --disable-warning=ExperimentalWarning --input-type=module <<'NODE'
import { DatabaseSync } from 'node:sqlite';
const slug = process.env.SURVIVAL_SLUG;
if (!slug) throw new Error('SURVIVAL_SLUG is required');
const db = new DatabaseSync(process.env.DATABASE_PATH, { timeout: 5000 });
try {
  db.exec('PRAGMA foreign_keys = ON');
  db.exec('BEGIN');
  try {
    const user = db
      .prepare('INSERT INTO users (github_id, login) VALUES (?, ?)')
      .run('survival-check', 'survival-check');
    const link = db
      .prepare('INSERT INTO links (user_id, slug) VALUES (?, ?)')
      .run(Number(user.lastInsertRowid), slug);
    const target = db
      .prepare(
        'INSERT INTO link_targets (link_id, version, target_url, created_by) VALUES (?, 1, ?, ?)',
      )
      .run(Number(link.lastInsertRowid), 'https://example.com/survival', Number(user.lastInsertRowid));
    db.prepare('UPDATE links SET active_target_id = ? WHERE id = ?').run(
      Number(target.lastInsertRowid),
      Number(link.lastInsertRowid),
    );
    db.exec('COMMIT');
  } catch (error) {
    db.exec('ROLLBACK');
    throw error;
  }
} finally {
  db.close();
}
NODE
}

request_hit() {
  compose exec -T -e SURVIVAL_SLUG="$SLUG" app node --input-type=module -e '
    const response = await fetch(`http://127.0.0.1:3000/${process.env.SURVIVAL_SLUG}`, {
      redirect: "manual",
    });
    if (response.status !== 302) {
      console.error(`expected 302, got ${response.status}`);
      process.exit(1);
    }
  '
}

run_step() {
  local name=$1 operation=$2 before after
  log "STEP $name"
  before=$(counts) || die "cannot read counts before $name"
  log "BEFORE $before"
  "$operation"
  wait_for_app
  after=$(counts) || die "cannot read counts after $name"
  log "AFTER $after"
  [[ $before == "$EXPECTED_COUNTS" ]] || die "$name: BEFORE was $before"
  [[ $after == "$EXPECTED_COUNTS" ]] || die "$name: AFTER was $after"
  log "OK $name"
}

op_restart() {
  log "RUN docker compose restart app"
  compose restart app >/dev/null
}

# No -v: the named volume is exactly what has to survive the down/up cycle.
op_recreate() {
  log "RUN docker compose down"
  compose down >/dev/null
  log "RUN docker compose up -d app"
  compose up -d app >/dev/null
}

# --force-recreate guarantees the container boots again even when the build is
# cached, so the migration check below runs against a real boot.
op_redeploy() {
  log "RUN docker compose up -d --build --force-recreate app"
  compose up -d --build --force-recreate app >/dev/null
}

check_migrations() {
  local out
  out=$(compose exec -T app node --disable-warning=ExperimentalWarning --input-type=module <<'NODE'
import { readdirSync } from 'node:fs';
import { DatabaseSync } from 'node:sqlite';
let db;
try {
  db = new DatabaseSync(process.env.DATABASE_PATH, { readOnly: true });
  const applied = Number(db.prepare('SELECT COUNT(*) AS n FROM schema_migrations').get().n);
  const files = readdirSync('dist/db/migrations').filter((name) => name.endsWith('.sql')).length;
  console.log(`applied=${applied} files=${files}`);
  if (applied !== files) process.exit(1);
} finally {
  db?.close();
}
NODE
  ) || die "schema_migrations does not match the migration files in the image"
  log "MIGRATIONS $out"
}

# Prints the reason the daemon restart is skipped; returns non-zero when it is
# not permitted. Restarting Docker touches every container on the host, so it is
# strictly opt-in instead of inferred from root access.
daemon_restart_reason() {
  if [[ ${SURVIVAL_DAEMON_RESTART:-0} != 1 ]]; then
    printf 'opt in with SURVIVAL_DAEMON_RESTART=1'
    return 1
  fi
  if [[ ! -d /run/systemd/system ]]; then
    printf 'systemd is not the init system on this host'
    return 1
  fi
  if ! command -v systemctl >/dev/null 2>&1; then
    printf 'systemctl is not installed'
    return 1
  fi
  if ! systemctl cat docker.service >/dev/null 2>&1; then
    printf 'docker.service is not known to systemd'
    return 1
  fi
  if [[ $(id -u) -ne 0 ]] && ! sudo -n true 2>/dev/null; then
    printf 'root or passwordless sudo is required'
    return 1
  fi
  return 0
}

restart_docker_daemon() {
  if [[ $(id -u) -eq 0 ]]; then
    systemctl restart docker
  else
    sudo -n systemctl restart docker
  fi
}

step_daemon_restart() {
  local reason before after
  log "STEP daemon-restart"
  if ! reason=$(daemon_restart_reason); then
    log "SKIP daemon-restart ($reason)"
    log "MANUAL see docs/RUNBOOK.md"
    return 0
  fi
  before=$(counts) || die "cannot read counts before daemon-restart"
  log "BEFORE $before"
  log "RUN systemctl restart docker"
  restart_docker_daemon || die "systemctl restart docker failed"
  wait_for_daemon
  wait_for_app
  after=$(counts) || die "cannot read counts after daemon-restart"
  log "AFTER $after"
  [[ $before == "$EXPECTED_COUNTS" ]] || die "daemon-restart: BEFORE was $before"
  [[ $after == "$EXPECTED_COUNTS" ]] || die "daemon-restart: AFTER was $after"
  log "OK daemon-restart"
}

require_docker
log "RUN docker compose down --volumes --remove-orphans (start clean)"
compose down --volumes --remove-orphans >/dev/null 2>&1 || true
log "RUN docker compose up -d --build app"
compose up -d --build app >/dev/null
wait_for_app

seed_link
request_hit
request_hit
request_hit
wait_for_counts "$EXPECTED_COUNTS"
log "SEED $EXPECTED_COUNTS"

run_step restart op_restart
run_step recreate op_recreate
run_step redeploy op_redeploy
check_migrations
step_daemon_restart

log "PASS survival $EXPECTED_COUNTS"
