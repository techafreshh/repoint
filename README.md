# Repoint

One stable short link per submission, repointable to whatever target is current -
with version-aware click evidence.

Repoint is a self-hosted link service for hackathon teams: every submission gets
one stable URL (`https://repoint.techa.pro/<slug>`) that 302-redirects to the
owner's current target (YouTube, Drive, Loom or any URL), so a video can be
swapped without resubmitting the link.

- Product requirements: [.agents/PRDs/PRD.md](.agents/PRDs/PRD.md)
- Agent operating rules: [AGENTS.md](AGENTS.md)
- Visual brief: [DESIGN.md](DESIGN.md)
- UI library ledger: [docs/UI_LIBRARY.md](docs/UI_LIBRARY.md)
- Operator docs: [DEPLOY.md](docs/DEPLOY.md), [RUNBOOK.md](docs/RUNBOOK.md), [ANALYTICS.md](docs/ANALYTICS.md), [ONBOARDING.md](docs/ONBOARDING.md)
- Acceptance evidence: [docs/EVIDENCE.md](docs/EVIDENCE.md)

## Stack

Node.js 22 LTS (>= 22.23.4 - the October 2026 security floor), TypeScript
(strict), Fastify 5, SQLite via `better-sqlite3`
(WAL), a React 19 SPA in `web/` built from techa-ui components with Tailwind CSS
v4, server-rendered EJS only for the redirect path's error pages, Caddy in front.

## Quickstart

```sh
nvm use                    # reads .nvmrc (22.24.0); skip if Node is already >= 22.23.4
npm ci
cp .env.example .env        # set GitHub OAuth credentials or keep DEV_AUTH=1
npm run dev                # http://localhost:3000
```

Sign in at `/login` with GitHub, or at `/dev-login` when `DEV_AUTH=1`. Then
create a link from `/dashboard` and open it to repoint it, inspect every past
target and watch the remaining-repoints warning. Documentation lives at `/docs` (analytics
caveats, raw export, privacy and abuse contact); the design reference (tokens,
type scale, components) is at `/docs/design`.

## Signing in

Accounts come from a GitHub OAuth app with the `read:user` scope only. In
GitHub, create the app with homepage `BASE_URL` and authorization callback
`BASE_URL/auth/github/callback`, then set `GITHUB_CLIENT_ID` and
`GITHUB_CLIENT_SECRET`.

- `GET /auth/github` starts the flow with a single-use `state` cookie.
- `GET /auth/github/callback` validates `state`, exchanges the code server-side
  and rotates the browser's existing session into a fresh one.
- Sessions live in SQLite and expire after 30 days of inactivity; each
  authenticated request slides the expiry forward.
- `GET /account/sessions` lists the account's live sessions and revokes one or
  all others; signing in again rotates only the presented session.
- Expired sessions are pruned at boot and every 24 hours; presenting an expired
  session cookie deletes its row immediately.
- `POST /logout` deletes the session row and clears the cookie.

`DEV_AUTH=1` adds `/dev-login` for local work only. Production startup fails
with `DEV_AUTH is not allowed in production`.

## Commands

```sh
npm ci                  # install dependencies
npm run dev             # builds CSS + SPA, then tsx watch src/server.ts (reads PORT, default 3000)
npm run dev:spa         # Vite HMR for the SPA on 5173, proxying the server paths to 3000
npm run build           # tsc -> dist/ + Tailwind CSS + SPA bundle + migrations
npm run build:spa       # vite build -> public/spa (served at /static/spa/)
npm start               # node dist/server.js (runs the build first)
npm run migrate         # apply SQL migrations (also runs at boot; tsx from a checkout, dist CLI in the runtime image)
npm run loadtest -- --rps 100 --duration 60   # redirect latency evidence (valid link required)
npm test                # vitest run
npm run test:watch      # vitest
npm run test:e2e        # playwright test
npm run lint            # eslint .
npm run typecheck       # tsc --noEmit for the server and the SPA
docker compose up --build -d   # app + bundled caddy (standalone host)
docker compose -f docker-compose.yml -f compose.prod.yaml up -d --build   # techa.pro VPS: shared Caddy gateway
docker compose down
```

## Operator CLI

Support operations without an admin web UI. Run it from a checkout with the
same env and `DATABASE_PATH` as the app:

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
  not expired. The override is operator-only and never appears in the web UI.
- An ambiguous login (two accounts sharing one GitHub login after a
  reassignment) prints every matching account id to stderr and exits `1`
  without changing anything; the stale account releases the login on its next
  sign-in.

Every command validates its arguments; an unknown slug or login prints a
message to stderr and exits `1`.

## Environment

Names only - values are never committed. See `.env.example`:
`DATABASE_PATH`, `BASE_URL`, `PORT`, `GITHUB_CLIENT_ID`, `GITHUB_CLIENT_SECRET`,
`SESSION_SECRET`, `IP_HASH_SECRET`, `RETENTION_DAYS`, `FREE_LINK_LIMIT`,
`FREE_REPOINT_LIMIT`, `CREATE_RATE_LIMIT`, `DEV_AUTH`, `LOADTEST_SKIP_HITS`,
`TRUST_PROXY`.

`SESSION_SECRET` and `IP_HASH_SECRET` are required when `NODE_ENV=production`;
development and test fall back to ephemeral per-process secrets so a clean
clone boots (dev sessions and visitor hashes do not survive a restart).

## Deployment

`docker compose up --build -d` runs the app behind Caddy (`Caddyfile`) on
`repoint.techa.pro`: Caddy terminates automatic HTTPS on the published ports 80
and 443 and proxies to `app:3000` over the internal network, while the app port
stays unpublished. State lives on the `app_data` volume (SQLite at
`/data/repoint.db`), `caddy_data` and `caddy_config`.

On the VPS, copy `.env.example` to `.env` and set `BASE_URL`
(`https://repoint.techa.pro`), a real `SESSION_SECRET`, `IP_HASH_SECRET` and the
GitHub OAuth pair; keep `DEV_AUTH=0`. `docker compose config --quiet` validates
the stack before you bring it up.

Backups and restores are operator scripts, not app features:
`scripts/backup.sh` takes an online SQLite snapshot (14 daily + 8 weekly
retention), and `scripts/restore.sh` verifies it on a scratch database before
it may replace `app_data`. See [docs/DEPLOY.md](docs/DEPLOY.md) to deploy and
[docs/RUNBOOK.md](docs/RUNBOOK.md) for the backup, offsite-copy and
restore-drill runbook.

Built with the pi-dark-factory.
