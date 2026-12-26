# Runbook

Day-2 operations for a running Repoint deployment: proving it is up,
restarting it, backing it up, restoring it, and handling support and abuse.
Installing and upgrading are covered in [DEPLOY.md](DEPLOY.md).

## Uptime check (/healthz)

```sh
curl -fsS https://repoint.techa.pro/healthz
# {"ok":true,"db":"ok","version":"0.1.0","uptime":123.45}
```

`/healthz` answers `200` when the process is alive and one cheap database query
succeeds, and `503` with `{"ok":false,"db":"error",...}` when the database probe
fails. A `503` means the process is still up but the database is not usable; a
connection error means the process or the proxy is down.

External monitor recipe:

- HTTPS `GET https://repoint.techa.pro/healthz`, every 60 seconds, expect
  status `200` and the keyword `"ok":true`; alert after 2 consecutive failures.
- A `HEAD` probe of `/healthz` returns the same status with no body, so a
  monitor that probes with `HEAD` also reads the service as up.
- A second monitor on one known slug with **redirects disabled**, expecting
  `302`. Following the redirect would blame the target's outage on Repoint.

In-stack check:

```sh
docker compose ps          # the app health column
docker compose logs --tail=100 app
```

What it does not prove: `/healthz` is process and database liveness only. It
does not prove that redirects resolve, that analytics are written, or that
TLS is valid for every browser - the slug monitor and the HTTPS check in
[DEPLOY.md](DEPLOY.md) cover those.

## Restart and redeploy

```sh
docker compose restart app                  # restart the app container
docker compose up -d --force-recreate app    # recreate it from the current image
docker compose restart caddy                # after editing Caddyfile
docker compose down && docker compose up -d  # whole stack
```

Never add `-v` to `docker compose down`: it deletes the `app_data` volume, and
that volume is the database.

After each operation:

```sh
docker compose ps
curl -fsS https://repoint.techa.pro/healthz
```

The survival check below proves the links and hits are still there after a
restart; `/healthz` alone does not.

## Migrations

The app applies pending migrations at boot, so a normal restart or redeploy is
enough. To apply them without restarting - during an incident, or after
restoring an older backup - run the documented command inside the running
container:

```sh
docker compose exec -T app npm run migrate
```

It prints the migrations it applied, for example:

```
applied: 004_link_limit_override.sql
```

A later run with nothing pending prints `database is up to date`. The command
reads the container's `DATABASE_PATH`, so it targets the same `app_data`
database the app serves. Repeating it is safe: every migration is recorded in
`schema_migrations` and never runs twice. In the runtime image it runs the
compiled CLI (`dist/db/migrate-cli.js`) because dev dependencies such as `tsx`
are not installed; a checkout with dev dependencies runs the TypeScript source
instead.

The app can stay up during a migration. Stop the stack only when you replace
the database file itself, as in the restore procedure below.

## Backup schedule

`scripts/backup.sh` takes an online snapshot with SQLite's backup API (the app
may keep serving), integrity-checks it, gzips it, writes a count manifest and
prunes old files. `scripts/restore.sh` restores it. Both scripts require
Node.js >= 22.16 with `node:sqlite` (`sqlite.backup()` landed in 22.16); the app
image already pins 22.24.

Never put backups inside `app_data` - the backup script refuses a backup
directory inside the database directory. The default is `<repo>/backups`.

On a host where the database is a plain filesystem path:

```sh
DATABASE_PATH=/srv/repoint/data/repoint.db \
BACKUP_DIR=/srv/repoint-backups \
scripts/backup.sh
```

Against the Compose stack, run a one-off container that mounts `app_data` at
`/data` and the backup directory separately (the app image does not ship
`scripts/`, so the checkout is mounted read-only). The container runs as `node`
(uid 1000), so the host backup directory must be writable by that uid:

```sh
mkdir -p /srv/repoint-backups && chown 1000:1000 /srv/repoint-backups
cd /srv/repoint
docker compose run --rm \
  -v /srv/repoint/scripts:/scripts:ro \
  -v /srv/repoint-backups:/backups \
  --entrypoint bash \
  app /scripts/backup.sh --database /data/repoint.db --backup-dir /backups
```

Output is machine-readable:

```
backup_file=/backups/repoint-20260101T120000123456789Z.db.gz
links=42
hits=1337
retention: kept_daily=14 kept_weekly=8 deleted=0
```

Schedule it with cron (or a systemd timer); Repoint does not schedule backups
itself. Replace `/srv/repoint`, `/srv/repoint-backups` and the rsync
destination with your paths - `/etc/cron.d/repoint-backup`:

```cron
SHELL=/bin/bash
PATH=/usr/local/sbin:/usr/local/bin:/usr/sbin:/usr/bin:/sbin:/bin
15 2 * * * root cd /srv/repoint && docker compose run --rm -v /srv/repoint/scripts:/scripts:ro -v /srv/repoint-backups:/backups --entrypoint bash app /scripts/backup.sh --database /data/repoint.db --backup-dir /backups >>/var/log/repoint-backup.log 2>&1
45 2 * * * root rsync -a --delete /srv/repoint-backups/ backup@offsite.example:/srv/repoint-backups/ >>/var/log/repoint-backup.log 2>&1
```

### Retention

The newest 14 archives are the daily set. Of what remains, the newest archive
per ISO week is kept for up to 8 weeks; everything else is deleted together
with its `.counts` manifest. Override with `BACKUP_DAILY_KEEP` and
`BACKUP_WEEKLY_KEEP`, or run only the pruning step:

```sh
BACKUP_DIR=/srv/repoint-backups scripts/backup.sh --retention-only
```

### The count manifest

Each archive has a sidecar `<archive>.counts` with the raw row counts of the
completed backup:

```
links=42
hits=1337
```

It is read from the backup, not from the live database, so an older backup with
fewer rows is still valid. Restore compares the manifest with the restored
database when the sidecar is present; a mismatch stops the restore.

### Offsite copy

A backup on the same VPS does not survive the VPS. The cron line above copies
the backup directory offsite; keep at least one copy on different storage:

```sh
rsync -av --delete /srv/repoint-backups/ backup@offsite.example:/srv/repoint-backups/
# or, with object storage configured in rclone:
rclone sync /srv/repoint-backups remote:repoint-backups
```

Verify a copied archive before trusting it:

```sh
gunzip -t /srv/repoint-backups/repoint-20260101T120000123456789Z.db.gz
```

Once a month, run the restore drill against a scratch directory (step 2 below)
and compare the printed counts with the manifest. A backup that has never
been restored is a guess.

## Restore procedure

Restore is two-phase: decompress, verify and count into a scratch database
first, and only then replace production. Corrupt input never reaches
`app_data`.

1. Stop the stack so the app is not writing while production is replaced:

   ```sh
   cd /srv/repoint
   docker compose down
   ```

2. Prove the backup on the scratch volume:

   ```sh
   docker compose run --rm \
     -v /srv/repoint/scripts:/scripts:ro \
     -v /srv/repoint-backups:/backups \
     --entrypoint bash \
     app /scripts/restore.sh --scratch --backup /backups/repoint-20260101T120000123456789Z.db.gz --scratch-dir /backups/scratch
   ```

   It prints `scratch_database=`, `links=` and `hits=` and stops there.

3. Restore into production (the stack is still down):

   ```sh
   docker compose run --rm \
     -v /srv/repoint/scripts:/scripts:ro \
     -v /srv/repoint-backups:/backups \
     --entrypoint bash \
     app /scripts/restore.sh --backup /backups/repoint-20260101T120000123456789Z.db.gz --database /data/repoint.db --scratch-dir /backups/scratch
   ```

   The script refuses to run while `docker compose ps` shows a running
   service; `--force` bypasses that check. Inside this one-off container the
   Docker CLI is absent, so the script skips the check - stopping the stack in
   step 1 is the operator's job. The old database is checkpointed and copied
   to `<database>.pre-restore.<timestamp>.<pid>` before the swap.

4. Start the stack and check it:

   ```sh
   docker compose up -d
   curl -fsS https://repoint.techa.pro/healthz
   ```

Without `--backup`, restore uses the newest `*.db.gz` in the backup directory.
Without `--scratch`, it still stages and verifies the scratch copy first.

### Failure behavior

Restore exits non-zero and leaves production untouched when the archive cannot
be decompressed, fails `PRAGMA integrity_check`, is not a Repoint database
(missing `links`/`hits`), has unreadable counts, or disagrees with its count
manifest. A truncated or corrupted `.gz` is rejected by `gzip` itself.

## Admin CLI

`npm run admin` runs `scripts/admin.ts` with the app's environment and
database. Commands:

```sh
npm run admin -- list-links [--user <github_login>]
npm run admin -- reset-repoints <slug>
npm run admin -- reset-limit <github_login>
```

- `list-links` prints one JSON object per link (soft-deleted ones included)
  with `slug`, `owner`, `target_url`, `repoint_count`, `deleted_at` and
  `expires_at`.
- `reset-repoints` sets a link's `repoint_count` to `0` and records an
  `admin_reset_repoints` event.
- `reset-limit` grants one account unlimited active links and records an
  `admin_reset_limit` event. `active_links` in its output and audit payload is
  the plan-slot count creation enforces: links that are not soft-deleted and
  not expired.
- An unknown slug or login prints a message to stderr and exits `1`.
- An ambiguous login (two accounts sharing one GitHub login after a
  reassignment) prints every matching account id to stderr and exits `1`
  without changing anything; the stale account releases the login on its next
  sign-in.

When the database only exists in the Compose volume, run the CLI in a one-off
container (requires `npm ci` once on the host so `tsx` exists in the mounted
checkout):

```sh
cd /srv/repoint
repoint_admin() {
  docker compose run --rm \
    -v "$PWD:/repo" -w /repo \
    --entrypoint node \
    app --import tsx scripts/admin.ts "$@"
}
repoint_admin list-links
repoint_admin list-links --user alice
repoint_admin reset-repoints onboarding-demo
repoint_admin reset-limit alice
```

The `app` service already mounts `app_data` at `/data`, so the CLI reads the
same database as the server. It is a brief second writer: do not run it in the
middle of a repoint or a restore. On a host with a plain database path, the
direct form works too:

```sh
DATABASE_PATH=/srv/repoint/data/repoint.db npm run admin -- list-links
```

## Abuse contact

The abuse contact for an instance is its operator: the person or team that
deployed and controls it. For the reference deployment that is the
maintainer of this repository - open an issue at
`https://github.com/techafreshh/repoint/issues` titled `abuse: <slug>`.

Include the slug, the target you were sent to, and what happened. An operator
can reset the owning account's limits with `repoint_admin reset-limit <login>`
above. There is no admin delete: deleting a link is an owner action
(`DELETE /api/links/:slug`), so act from the owner's account or with a direct
database statement. A direct delete of a link also removes its target versions
and hits, while its audit events survive with `link_id` NULL. No raw IP address
exists anywhere, so a visitor cannot be traced by address - only the link and
its targets can be acted on.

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
contract), or backup/restore (see the restore procedure above).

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
the last verified backup instead (see the restore procedure above), then
investigate.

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

Exit status is `0` only for a clean run: p95 below 50 ms and no failed
requests. It is `1` when p95 is 50 ms or more, or when any request failed - a
run where every request fails (an unreachable stack) must not read as success
just because fast failures keep p95 low. The error count is also in the JSON.
Evidence files
are run artifacts and are gitignored; copy one somewhere durable when it must
outlive the checkout. A local staging figure is acceptable when the VPS is
unavailable - the `environment` block records where the number came from.

## Cleanup

The script removes its isolated stack on exit. After a run with
`SURVIVAL_KEEP_STACK=1`:

```sh
docker compose -p repoint-survival down --volumes --remove-orphans
```
