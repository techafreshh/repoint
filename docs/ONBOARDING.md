# Onboarding a second team

The walkthrough, in order:

1. **Create** a link - `POST /api/links`
2. **Repoint** it - `PATCH /api/links/<slug>/target`
3. **Export** the hits - `GET /api/links/<slug>/hits.csv`
4. **Restore** a backup - `scripts/restore.sh`

## 1. Deploy your own instance

Prerequisites:

- An Ubuntu/Debian VPS with Docker Engine and Compose v2 installed
  (<https://docs.docker.com/engine/install/>), root or sudo, and ports 80/443
  open.
- A DNS `A` record (and `AAAA` when the VPS has IPv6) for your domain, for
  example `repoint.example.com`.
- A GitHub OAuth app with homepage `https://repoint.example.com` and callback
  `https://repoint.example.com/auth/github/callback`.

The examples assume you are root (or prefix commands with `sudo`) and deploy to
`/opt/repoint`.

```sh
DOMAIN=repoint.example.com
BASE=https://$DOMAIN
git clone https://github.com/techafreshh/repoint.git /opt/repoint
cd /opt/repoint
cp .env.example .env
sed -i "s/repoint\.techa\.pro/$DOMAIN/" Caddyfile
sed -i "s|^BASE_URL=.*|BASE_URL=$BASE|" .env
sed -i "s/^SESSION_SECRET=.*/SESSION_SECRET=$(openssl rand -hex 32)/" .env
sed -i "s/^IP_HASH_SECRET=.*/IP_HASH_SECRET=$(openssl rand -hex 32)/" .env
sed -i "s/^DEV_AUTH=.*/DEV_AUTH=0/" .env
${EDITOR:-vi} .env     # GITHUB_CLIENT_ID, GITHUB_CLIENT_SECRET
docker compose config --quiet
docker compose up -d --build
curl -fsS "$BASE/healthz"
```

Then sign in at `$BASE/login` with GitHub and read the session cookie out of the
browser (DevTools > Application > Cookies > `repoint_session`). The API has no
CLI login, so the shell keeps that cookie and the CSRF token:

```sh
BASE=https://repoint.example.com
COOKIE='repoint_session=...'   # from DevTools
CSRF=$(curl -fsS -H "Cookie: $COOKIE" "$BASE/api/csrf" | sed -E 's/.*"csrfToken":"([^"]+)".*/\1/')
```

Every mutation below sends both headers. Keep the token out of shell history
files you share.

## 2. Create a link

```sh
curl -fsS -X POST "$BASE/api/links" \
  -H "Cookie: $COOKIE" -H "X-CSRF-Token: $CSRF" \
  -H 'content-type: application/json' \
  -d '{"slug":"onboarding-demo","targetUrl":"https://example.com/"}'
```

Expected `201` with `slug`, `shortUrl`, `activeTarget` (`version: 1`) and
`repointsRemaining` (`null` when the account's plan has no repoint cap). A
fresh account may create one active link by default;
the second one answers `409 {"error":"free_link_limit"}` until the first link is
deleted or expires, or an operator grants a limit reset.

## 3. Repoint it

```sh
curl -fsS -X PATCH "$BASE/api/links/onboarding-demo/target" \
  -H "Cookie: $COOKIE" -H "X-CSRF-Token: $CSRF" \
  -H 'content-type: application/json' \
  -d '{"targetUrl":"https://example.org/"}'
curl -sS -o /dev/null -w '%{http_code} %{redirect_url}\n' "$BASE/onboarding-demo"
```

Expected `200` with `activeTarget.version` 2, then `302 https://example.org/`.
A target that fails its health check answers `422 {"error":"health_warning"}`;
check the target yourself, then re-send the same request with
`"confirmWarning":true`. Each link has three repoints by default.

## 4. Export the hits

```sh
curl -sS -o /dev/null "$BASE/onboarding-demo"
curl -sS -o /dev/null "$BASE/onboarding-demo"
curl -fsS -H "Cookie: $COOKIE" "$BASE/api/links/onboarding-demo/hits.csv" -o hits.csv
curl -fsS -H "Cookie: $COOKIE" "$BASE/api/links/onboarding-demo/hits.json" -o hits.json
curl -fsS -H "Cookie: $COOKIE" "$BASE/api/links/onboarding-demo/hits.csv?kind=human" -o hits-human.csv
head -n 5 hits.csv
```

The raw export includes bot-labeled hits and 30-second duplicates;
`kind=human` narrows it to non-bot, non-duplicate rows. `from`, `to` and
`version` also filter. [ANALYTICS.md](ANALYTICS.md) explains what a click does
and does not prove.

## 5. Restore a backup

Take a backup first, prove it on the scratch volume, then replace production -
the stack must be stopped for the production restore.

```sh
cd /opt/repoint
mkdir -p backups
chown 1000:1000 backups   # the container runs as uid 1000; skip if you are already that user
docker compose run --rm \
  -v "$PWD/scripts:/scripts:ro" -v "$PWD/backups:/backups" \
  --entrypoint bash \
  app /scripts/backup.sh --database /data/repoint.db --backup-dir /backups
BACKUP_NAME=$(basename "$(ls -1t backups/*.db.gz | head -n 1)")
docker compose run --rm \
  -v "$PWD/scripts:/scripts:ro" -v "$PWD/backups:/backups" \
  --entrypoint bash \
  app /scripts/restore.sh --scratch --backup "/backups/$BACKUP_NAME" --scratch-dir /backups/scratch
docker compose down
docker compose run --rm \
  -v "$PWD/scripts:/scripts:ro" -v "$PWD/backups:/backups" \
  --entrypoint bash \
  app /scripts/restore.sh --backup "/backups/$BACKUP_NAME" --database /data/repoint.db --scratch-dir /backups/scratch
docker compose up -d
curl -fsS "$BASE/healthz"
curl -sS -o /dev/null -w '%{http_code}\n' "$BASE/onboarding-demo"   # 302
```

The scratch run prints the restored `links=` and `hits=` counts and changes
nothing. The production run repeats that verification and only then swaps the
database, keeping the old one as `<database>.pre-restore.<timestamp>.<pid>`.
[RUNBOOK.md](RUNBOOK.md) covers scheduling backups offsite and the failure
behavior.

## Status

This walkthrough has not yet been performed end-to-end by a second team on a
clean VPS. Until that outside witness exists, treat the second-team onboarding
success criterion as pending: the steps above are verified individually, not
as one onboarding.
