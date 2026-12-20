# Deployment

How to install, upgrade and verify Repoint on a VPS with Docker Compose and
Caddy. Day-2 operations - uptime checks, restarts, backups, restores, the admin
CLI and abuse handling - live in [RUNBOOK.md](RUNBOOK.md).

## What the deploy assumes

- **DNS**: an `A` record for `repoint.techa.pro` points at the VPS (add an
  `AAAA` record when the VPS has IPv6). Ports `80` and `443` are reachable:
  Caddy answers the ACME HTTP-01 challenge on `80` and serves TLS on `443`.
- **Docker Engine + Compose v2** on the host.
- **A GitHub OAuth app** whose homepage is `https://repoint.techa.pro` and
  whose authorization callback is
  `https://repoint.techa.pro/auth/github/callback` (the app builds that URL
  from `BASE_URL` in `src/auth/routes.ts`).
- **A checkout** of the repo on the VPS. The examples use `/srv/repoint`.
- **Node.js >= 22.16** on the host to run `scripts/backup.sh` or
  `scripts/restore.sh` outside the app image (`node:sqlite`).

## The stack

`docker compose up -d --build` starts two services:

- `app` - the Fastify process on port 3000 (not published). Its SQLite
  database is `/data/repoint.db` on the `app_data` volume; that volume is the
  only state the app needs.
- `caddy` - automatic HTTPS on ports 80/443, proxying `repoint.techa.pro` to
  `app:3000`. It reads the repo-root `Caddyfile`, mounted read-only at
  `/etc/caddy/Caddyfile`; changing the domain means editing `Caddyfile` and
  running `docker compose restart caddy`. Certificates live on
  `caddy_data`/`caddy_config` and are reissued if lost; they are not part of a
  database backup.

The service definitions are in `docker-compose.yml`.

## Environment

```sh
cd /srv/repoint
cp .env.example .env
sed -i "s/^SESSION_SECRET=.*/SESSION_SECRET=$(openssl rand -hex 32)/" .env
sed -i "s/^IP_HASH_SECRET=.*/IP_HASH_SECRET=$(openssl rand -hex 32)/" .env
${EDITOR:-vi} .env
docker compose config --quiet
```

`${EDITOR:-vi} .env` is where you set:

- `BASE_URL=https://repoint.techa.pro`
- `GITHUB_CLIENT_ID` and `GITHUB_CLIENT_SECRET` from the OAuth app
- `DEV_AUTH=0` - Compose forwards it and the app refuses to boot when it is
  enabled
- optionally `FREE_LINK_LIMIT`, `FREE_REPOINT_LIMIT`, `RETENTION_DAYS` and
  `CREATE_RATE_LIMIT`

A stray `DEV_AUTH=1` in `.env` stops `docker compose up` with
`DEV_AUTH is not allowed in production` instead of being silently ignored.

The same applies to every other documented variable: Compose forwards an
explicit allowlist from `.env` instead of mounting the whole file with
`env_file`, so the container environment stays reviewable in
`docker-compose.yml` and a clean checkout still validates without a `.env`.
`tests/unit/deployment-config.test.ts` fails when a variable documented in
`.env.example` has no Compose entry, so the two files change together.

Production refuses to boot without `SESSION_SECRET` and `IP_HASH_SECRET`.
Both must be set explicitly: an invented per-process secret silently resets
rate-limit buckets and visitor dedupe keys on every restart. Values are never
committed - `.env` is the only place they live on the host.

`docker compose config --quiet` validates the stack and the interpolated
environment before anything starts.

## Deploy

```sh
cd /srv/repoint
docker compose up -d --build
docker compose ps
curl -fsS https://repoint.techa.pro/healthz
```

Migrations run at boot and are additive, so a first deploy and an upgrade are
the same command. `/healthz` answers `200` with
`{"ok":true,"db":"ok","version":...,"uptime":...}` when the process and the
database are ready, and `503` when the database probe fails.

## Deploying behind the shared gateway (techa.pro VPS)

On the techa.pro VPS the edge is a shared Caddy gateway
(`caddy-gateway-caddy-1`) that already owns host ports 80/443, so the bundled
`caddy` service must never start there. `compose.prod.yaml` overrides the stack
for that model:

- `app` joins the external `web_gateway` network under the alias `repoint`; no
  host port is published.
- the bundled `caddy` service moves behind the `standalone-caddy` profile, so a
  plain `up` skips it.

```sh
cd /home/ubuntu/repoint
docker compose -f docker-compose.yml -f compose.prod.yaml up -d --build
```

The gateway routes `repoint.techa.pro` to `repoint:3000` from
`~/caddy-gateway/Caddyfile`. Edit that file, then format, validate and reload
inside the gateway container - editing alone changes nothing:

```sh
docker exec caddy-gateway-caddy-1 caddy fmt --overwrite /etc/caddy/Caddyfile
docker exec caddy-gateway-caddy-1 caddy validate --config /etc/caddy/Caddyfile
docker exec caddy-gateway-caddy-1 caddy reload --config /etc/caddy/Caddyfile
```

Verify the network path from the gateway before checking the public URL:

```sh
docker exec caddy-gateway-caddy-1 getent hosts repoint
docker exec caddy-gateway-caddy-1 wget -qO- --timeout=3 http://repoint:3000/healthz
curl -fsS https://repoint.techa.pro/healthz
```

Use the standalone stack (`docker compose up -d --build`) only on a host where
Repoint itself owns ports 80/443.

## HTTPS verification

```sh
curl -fsS https://repoint.techa.pro/healthz
curl -sS -o /dev/null -w '%{http_code}\n' https://repoint.techa.pro/healthz
openssl s_client -connect repoint.techa.pro:443 -servername repoint.techa.pro </dev/null 2>/dev/null \
  | openssl x509 -noout -subject -issuer -dates
docker compose logs caddy | grep -i 'certificate obtained'
```

The certificate should be issued by a public CA (Caddy's internal "local CA"
means the ACME challenge failed) and cover `repoint.techa.pro`. `curl -I` works
for `/healthz` and link slugs; `/` and the dashboard/auth pages still require
`GET` because only those routes register `HEAD` (`exposeHeadRoutes` is off in
`src/app.ts`).

When HTTPS fails, a wrong DNS record or a closed port shows up as Caddy
retrying ACME; `docker compose logs caddy` names the reason.

## Redeploy and rollback

```sh
cd /srv/repoint
git pull --ff-only
docker compose up -d --build
docker compose ps
curl -fsS https://repoint.techa.pro/healthz
```

To roll back, check out the previous commit and rebuild:

```sh
git log --oneline -5
git checkout <previous-commit>
docker compose up -d --build
curl -fsS https://repoint.techa.pro/healthz
git checkout main   # return to the deploy branch once the rollback is resolved
```

The database is not downgraded. If the old code cannot read it, restore the
pre-deploy backup instead (see the restore procedure in [RUNBOOK.md](RUNBOOK.md)).

## Operations

Uptime monitoring, restart procedures, the backup schedule, restore steps, the
admin CLI and the abuse contact are all in [RUNBOOK.md](RUNBOOK.md).
