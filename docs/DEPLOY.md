# Deployment and recovery

How to run Repoint on a VPS, back it up and restore it. The short version: the
app runs behind Caddy from Docker Compose, backups are online SQLite snapshots
kept outside the `app_data` volume, and a restore always proves itself on a
scratch database before it can replace production.

## The stack

`docker compose up --build -d` starts two services:

- `app` - the Fastify process on port 3000 (not published). Its SQLite database
  is `/data/repoint.db` on the `app_data` volume; that volume is the only state
  the app needs.
- `caddy` - automatic HTTPS on ports 80/443, proxying `repoint.techa.pro` to
  `app:3000`. Certificates live on `caddy_data`/`caddy_config` and are reissued
  if lost; they are not part of a database backup.

On the VPS, copy `.env.example` to `.env` and set at least `BASE_URL`, a real
`SESSION_SECRET`, `IP_HASH_SECRET` and the GitHub OAuth pair. Keep `DEV_AUTH=0`.
`docker compose config --quiet` validates the stack before you bring it up.

## Deploy and upgrade

```sh
git pull
docker compose up --build -d
docker compose ps
curl -fsS https://repoint.techa.pro/healthz
```

Migrations run at boot and are additive, so an upgrade is the same command as a
fresh start. `/healthz` answers `200` when the process and database are ready;
point your uptime monitor at it.

Restart, redeploy and daemon-restart survival checks (with their evidence log)
and the manual daemon-restart procedure live in [RUNBOOK.md](RUNBOOK.md).

## Backup

`scripts/backup.sh` takes an online snapshot with SQLite's backup API (the app
may keep serving), integrity-checks it, gzips it, writes a count manifest and
prunes old files. `scripts/restore.sh` restores it. Both need Node.js >= 22.16
with `node:sqlite`; the app image already pins 22.24.

Never put backups inside `app_data` - the backup script refuses a
`BACKUP_DIR` inside the database directory. The default is `<repo>/backups`.

On a host where the database is a plain filesystem path:

```sh
DATABASE_PATH=/srv/repoint/data/repoint.db \
BACKUP_DIR=/srv/repoint-backups \
scripts/backup.sh
```

Against the Compose stack, run a one-off container that mounts `app_data` at
`/data` and the backup directory separately (the app image does not ship
`scripts/`, so the checkout is mounted read-only). The container runs as
`node` (uid 1000), so the host backup directory must be writable by that uid:

```sh
mkdir -p backups && chown 1000:1000 backups
docker compose run --rm \
  -v "$PWD/scripts:/scripts:ro" \
  -v "$PWD/backups:/backups" \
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

### Retention

The newest 14 archives are the daily set. Of what remains, the newest archive
per ISO week is kept for up to 8 weeks; everything else is deleted together
with its `.counts` manifest. Override with `BACKUP_DAILY_KEEP` and
`BACKUP_WEEKLY_KEEP`, or run only the pruning step:

```sh
BACKUP_DIR=/srv/repoint-backups scripts/backup.sh --retention-only
```

Schedule the backup with cron or a systemd timer; Repoint does not schedule it
itself.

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

## Restore

Restore is two-phase: decompress, verify and count into a scratch database
first, and only then replace production. Corrupt input never reaches
`app_data`.

1. Stop the stack so the app is not writing while production is replaced:

   ```sh
   docker compose down
   ```

2. Prove the backup on the scratch volume:

   ```sh
   docker compose run --rm \
     -v "$PWD/scripts:/scripts:ro" \
     -v "$PWD/backups:/backups" \
     --entrypoint bash \
     app /scripts/restore.sh --scratch --backup /backups/repoint-20260101T120000123456789Z.db.gz --scratch-dir /backups/scratch
   ```

   It prints `scratch_database=`, `links=` and `hits=` and stops there.

3. Restore into production (the stack is still down):

   ```sh
   docker compose run --rm \
     -v "$PWD/scripts:/scripts:ro" \
     -v "$PWD/backups:/backups" \
     --entrypoint bash \
     app /scripts/restore.sh --backup /backups/repoint-20260101T120000123456789Z.db.gz --database /data/repoint.db --scratch-dir /backups/scratch
   ```

   The script also refuses to run while `docker compose ps` shows a running
   service; `--force` bypasses that check, for example when Docker is not
   reachable. The old database is checkpointed and copied to
   `<database>.pre-restore.<timestamp>.<pid>` before the swap.

4. Start the stack and check it:

   ```sh
   docker compose up -d
   curl -fsS https://repoint.techa.pro/healthz
   ```

Without `--backup`, restore uses the newest `*.db.gz` in `BACKUP_DIR`. Without
`--scratch`, it still stages and verifies the scratch copy first.

### Failure behavior

Restore exits non-zero and leaves production untouched when the archive cannot
be decompressed, fails `PRAGMA integrity_check`, is not a Repoint database
(missing `links`/`hits`), has unreadable counts, or disagrees with its count
manifest. A truncated or corrupted `.gz` is rejected by `gzip` itself.

## Offsite copy

A backup on the same VPS does not survive the VPS. Copy the backup directory
offsite after each run (or from cron), and keep at least one copy on different
storage:

```sh
rsync -av --delete /srv/repoint-backups/ backup@offsite.example:/srv/repoint-backups/
# or, with object storage configured in rclone:
rclone sync /srv/repoint-backups remote:repoint-backups
```

Verify a copied archive before trusting it:

```sh
gunzip -t /srv/repoint-backups/repoint-20260101T120000123456789Z.db.gz
```

Once a month, run the restore drill against a scratch directory (step 2 above)
and compare the printed counts with the manifest. A backup that has never
been restored is a guess.
