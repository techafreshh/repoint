# Runbook

Operational procedures that must hold across restarts and redeploys. Deploying,
backing up and restoring are covered in [DEPLOY.md](DEPLOY.md); this file covers
proving that a running deployment keeps its links and hits.

## Survival check

`tests/e2e/survival.sh` seeds one link and three hits into an isolated Compose
stack, then checks the counts after each operation:

1. `docker compose restart app`
2. `docker compose down` + `docker compose up -d`
3. `docker compose up -d --build --force-recreate` (redeploy, migrations run at
   boot)
4. `systemctl restart docker` (only when the host permits it)

Each executed step writes `BEFORE links=1 hits=3` and `AFTER links=1 hits=3` to
an evidence log; a step fails when either line differs.

What it proves: the `app_data` SQLite database survives container and daemon
restarts, and the boot migration runner is idempotent on an existing database.

What it does not prove: Caddy/TLS (its volumes are not part of the link/hit
contract), or backup/restore (see [DEPLOY.md](DEPLOY.md)).

### Prerequisites

- Docker Engine with Compose v2 on the host (nothing else; the count query runs
  inside the app container).
- For the daemon-restart step: systemd, a `docker.service` unit, and root or
  passwordless sudo.

### Run

```sh
bash tests/e2e/survival.sh
# or
npm run test:survival
```

The script uses its own Compose project (`repoint-survival` by default) with
its own volume and starts only `app`, so it never touches production data and
never binds Caddy's ports 80/443. It removes the stack when it exits.

| Variable | Default | Meaning |
| --- | --- | --- |
| `SURVIVAL_PROJECT` | `repoint-survival` | Isolated Compose project name |
| `SURVIVAL_SLUG` | `survival-check` | Slug of the seeded link |
| `SURVIVAL_KEEP_STACK` | `0` | Keep the stack after the run for debugging |
| `SURVIVAL_DAEMON_RESTART` | `0` | Also run the daemon-restart step |
| `SURVIVAL_SETTLE_ATTEMPTS` | `60` | Poll attempts before a wait fails |
| `SURVIVAL_EVIDENCE` | `docs/evidence/survival-<timestamp>.log` | Evidence log path |

### Reading the evidence

A passing run looks like:

```
SEED links=1 hits=3
STEP restart
BEFORE links=1 hits=3
AFTER links=1 hits=3
OK restart
...
MIGRATIONS applied=<n> files=<n>
STEP daemon-restart
SKIP daemon-restart (systemd is not the init system on this host)
MANUAL see docs/RUNBOOK.md
PASS survival links=1 hits=3
```

`SKIP daemon-restart (<reason>)` is expected on hosts without systemd, without
root/sudo, or when `SURVIVAL_DAEMON_RESTART=1` was not set. Evidence logs are run
artifacts and are gitignored; copy one somewhere durable if it needs to outlive
the checkout.

## Docker daemon restart (manual step)

`systemctl restart docker` restarts every container on the host, so it is never
run implicitly. When the host allows it, the survival script does it for you
with `SURVIVAL_DAEMON_RESTART=1`. Otherwise do it by hand and record the same
evidence lines.

Count the rows first (the command is the one the script uses):

```sh
counts() {
  docker compose exec -T app node --disable-warning=ExperimentalWarning --input-type=module -e '
import { DatabaseSync } from "node:sqlite";
const db = new DatabaseSync(process.env.DATABASE_PATH, { readOnly: true });
try {
  const links = db.prepare("SELECT COUNT(*) AS n FROM links").get().n;
  const hits = db.prepare("SELECT COUNT(*) AS n FROM hits").get().n;
  console.log(`links=${links} hits=${hits}`);
} finally {
  db.close();
}
'
}
```

Then:

```sh
EVIDENCE=docs/evidence/survival-$(date -u +%Y%m%dT%H%M%SZ).log
BEFORE=$(counts)
printf 'STEP daemon-restart\nBEFORE %s\n' "$BEFORE" | tee -a "$EVIDENCE"

sudo systemctl restart docker
until docker info >/dev/null 2>&1; do sleep 1; done
until curl -fsS https://repoint.techa.pro/healthz >/dev/null; do sleep 2; done

AFTER=$(counts)
printf 'AFTER %s\n' "$AFTER" | tee -a "$EVIDENCE"
if [ "$BEFORE" = "$AFTER" ]; then
  echo "OK daemon-restart" | tee -a "$EVIDENCE"
else
  echo "FAIL daemon-restart" | tee -a "$EVIDENCE"
fi
```

Containers return because both services use `restart: unless-stopped`. If the
counts differ, stop: do not redeploy or run migrations over the data. Restore
the last verified backup instead ([DEPLOY.md](DEPLOY.md)), then investigate.

## Latency measurement

`scripts/loadtest.ts` measures the public redirect path at a fixed request
rate and records the result as evidence. The PRD budget is p95 under 50 ms at
100 rps.

Prerequisites:

- A running stack (local or VPS) with at least one valid link: not deleted, not
  expired, and with an active target.
- Both the app and the loadtest started with `LOADTEST_SKIP_HITS=1`, so hit and
  analytics writes stay out of the measurement. The flag is test-only: the app
  (and the script) refuse to start with it when `NODE_ENV=production`.

```sh
LOADTEST_SKIP_HITS=1 npm run dev
# in another shell
LOADTEST_SKIP_HITS=1 npm run loadtest -- --rps 100 --duration 60
```

Options and defaults: `--rps 100`, `--duration 60`, `--slug` (defaults to the
first valid link in `DATABASE_PATH`, read read-only), `--base-url` (defaults to
`BASE_URL`), `--evidence-dir` (defaults to `docs/evidence`).

stdout is one JSON object with `p50`, `p95`, `p99`, `min`, `max`, `mean`,
`requests`, `errors`, `rps`, `slug`, `skipHits` and an `environment` block; the
same object is written to `docs/evidence/latency-<timestamp>.json`. Progress,
warnings and the evidence path go to stderr.

Exit status is `0` when p95 is below 50 ms and `1` when it is 50 ms or more.
Errors are reported in the JSON, not folded into the exit code. Evidence files
are run artifacts and are gitignored; copy one somewhere durable when it must
outlive the checkout. A local staging figure is acceptable when the VPS is
unavailable - the `environment` block records where the number came from.

## Cleanup

The script removes its isolated stack on exit. After a run with
`SURVIVAL_KEEP_STACK=1`:

```sh
docker compose -p repoint-survival down --volumes --remove-orphans
```
