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

## Stack

Node.js 22 LTS, TypeScript (strict), Fastify 5, SQLite via `better-sqlite3`
(WAL), server-rendered EJS + Tailwind CSS v4 (Preline markup), Caddy in front.

## Quickstart

```sh
npm ci
cp .env.example .env        # set GitHub OAuth credentials or keep DEV_AUTH=1
npm run dev                # http://localhost:3000
```

Sign in at `/login` with GitHub, or at `/dev-login` when `DEV_AUTH=1`. Then
create a link from `/dashboard` and open it to repoint it, inspect every past
target and watch the remaining-repoints warning. The design reference (tokens,
type scale, components) lives at `/docs`.

## Signing in

Accounts come from a GitHub OAuth app with the `read:user` scope only. In
GitHub, create the app with homepage `BASE_URL` and authorization callback
`BASE_URL/auth/github/callback`, then set `GITHUB_CLIENT_ID` and
`GITHUB_CLIENT_SECRET`.

- `GET /auth/github` starts the flow with a single-use `state` cookie.
- `GET /auth/github/callback` validates `state`, exchanges the code server-side
  and creates a session row.
- Sessions live in SQLite and expire after 30 days of inactivity; each
  authenticated request slides the expiry forward.
- `POST /logout` deletes the session row and clears the cookie.

`DEV_AUTH=1` adds `/dev-login` for local work only. Production startup fails
with `DEV_AUTH is not allowed in production`.

## Commands

```sh
npm ci                  # install dependencies
npm run dev             # tsx watch src/server.ts (reads PORT, default 3000)
npm run build           # tsc -> dist/ + Tailwind CSS + migrations
npm start               # node dist/server.js (runs the build first)
npm run migrate         # apply SQL migrations (also runs at boot)
npm test                # vitest run
npm run test:watch      # vitest
npm run test:e2e        # playwright test
npm run lint            # eslint .
npm run typecheck       # tsc --noEmit
docker compose up --build -d   # app + caddy on the VPS
docker compose down
```

## Environment

Names only - values are never committed. See `.env.example`:
`DATABASE_PATH`, `BASE_URL`, `PORT`, `GITHUB_CLIENT_ID`, `GITHUB_CLIENT_SECRET`,
`SESSION_SECRET`, `IP_HASH_SECRET`, `RETENTION_DAYS`, `FREE_LINK_LIMIT`,
`FREE_REPOINT_LIMIT`, `CREATE_RATE_LIMIT`, `DEV_AUTH`, `TRUST_PROXY`, `ADMIN_GITHUB_LOGINS`.

`SESSION_SECRET` is required when `NODE_ENV=production`; development and test
fall back to an ephemeral per-process secret so a clean clone boots (dev
sessions do not survive a restart).

## Deployment

`docker compose up --build -d` runs the app behind Caddy (`Caddyfile`), with the
SQLite database on the `repoint-data` volume. Set `SITE_ADDRESS` to the public
hostname and provide a real `SESSION_SECRET` in `.env` on the VPS.

Built with the pi-dark-factory.
