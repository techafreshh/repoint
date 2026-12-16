# Agent operating rules - Repoint

## Project overview

Repoint is a self-hosted link service for hackathon teams: one stable short URL
per submission (`https://repoint.techa.pro/<slug>`) that 302-redirects to the
owner's current target (YouTube, Drive, Loom or any URL), so a video can be
swapped without resubmitting the link. Every hit is logged against the target
version that was live, so the dashboard can show what happened before and after
each swap. Users sign in with GitHub; each owner edits only their own links.

## Tech stack

- Node.js 22 LTS, TypeScript (strict), Fastify 5
- SQLite via `better-sqlite3`, WAL mode, migrations in plain SQL
- Server-rendered EJS + Tailwind CSS (no SPA, no React), minimal vanilla JS for charts
- Caddy 2 in front (automatic HTTPS) - Docker Compose deployment
- Zod for boundary validation, Vitest for unit/integration, Playwright for e2e
- GitHub OAuth (scope `read:user`) for accounts

## Commands

These are the contract the walking skeleton must establish; if a command is
missing after the first issue, fix the repo, not the readers.

```sh
npm ci                  # install dependencies
npm run dev             # tsx watch src/server.ts (reads PORT, default 3000)
npm run build           # tsc -> dist/
npm start               # node dist/server.js (reads PORT)
npm run migrate         # apply SQL migrations (also runs at boot)
npm test                # vitest run
npm run test:watch      # vitest
npm run test:e2e        # playwright test
npm run lint            # eslint .
npm run typecheck       # tsc --noEmit
docker compose up --build -d   # app + caddy on the VPS
docker compose down
```

## Architecture and module map

One process, one SQLite writer. Dependency direction is
`server -> app -> routes -> services -> db`; `db` is the only module that opens
the database.

```
src/server.ts        entrypoint: migrations, Fastify listen on PORT
src/app.ts           plugins, route registration, error handler
src/config.ts        env parsing/validation (zod)
src/db/              connection, migrations runner, queries
src/auth/            GitHub OAuth, session store, CSRF
src/links/           slug rules, create/delete, repoint transaction, plan limits
src/redirect/        public GET|HEAD /:slug hot path
src/hits/            raw hit insert, bot rules, dedupe, retention
src/health/          target health checks (YouTube, Drive, Loom, generic)
src/dashboard/       server-rendered pages (EJS)
src/api/             JSON endpoints (session + CSRF)
views/               EJS templates
public/              compiled Tailwind CSS, tiny chart JS
migrations/          numbered .sql files
tests/               unit/, integration/, e2e/
docs/                DEPLOY.md, RUNBOOK.md, ANALYTICS.md, ONBOARDING.md, UI_LIBRARY.md
```

The redirect path (`src/redirect`) must not import dashboard or auth modules,
and must never wait on analytics writes to build its response.

File-size budget: 800 lines hard, 400 soft, 800 for a new file (tests 1500).
Split modules before they reach the cap.

## Conventions and patterns

- TypeScript strict; no `any` in exported signatures; `unknown` + narrow at edges.
- Validate every boundary (env, params, query, body) with Zod.
- Redirects are always `302` with
  `cache-control: no-store, no-cache, must-revalidate, max-age=0, private`,
  `pragma: no-cache`, `expires: 0`. Never `301`/`308`.
- Target versions are immutable: a repoint inserts a new `link_targets` row and
  flips `links.active_target_id` in one transaction; hits keep their `target_id`.
- Plan limits are enforced in `src/links` on the server, never only in the UI.
- Hits are append-only; only the retention job deletes them.
- No raw IPs anywhere (DB, app logs, proxy logs). Visitor identity is a
  truncated HMAC with a daily-rotated salt.
- SQLite: `journal_mode=WAL`, `foreign_keys=ON`, prepared statements only.
- Auth: `HttpOnly; Secure; SameSite=Lax` session cookie, CSRF token on every
  mutation, ownership check on every link mutation.
- HTML: escaped EJS output (`<%=`); never `<%-` with user data.
- UI: Tailwind only, follow `DESIGN.md`; the approved component library and its
  rationale live in `docs/UI_LIBRARY.md`. Dashboard is EJS - do not introduce
  React/Next without an operator decision.
- Logs: structured JSON, no secrets, no raw IPs, no full cookies.
- Migrations are additive and idempotent; the runner executes at boot.

## Testing

- Unit and integration tests in Vitest; integration tests use a temp SQLite file
  per suite and Fastify `inject`.
- Playwright covers real-browser behavior, including the returning-visitor
  post-swap test: visit the link, repoint it, revisit in the same context, and
  assert the new target.
- Bot-detection rules are tested against captured user-agent fixtures.
- Dashboard totals must reconcile against the raw hit table in a test - never
  assert the chart without the log.
- Never weaken a test to make a lap pass; fix the product or file a discovery.

## Environment and secrets

Names only - values are never committed and never printed (see `.env.example`).

`DATABASE_PATH`, `BASE_URL`, `PORT`, `GITHUB_CLIENT_ID`, `GITHUB_CLIENT_SECRET`,
`SESSION_SECRET`, `IP_HASH_SECRET`, `RETENTION_DAYS`, `FREE_LINK_LIMIT`,
`FREE_REPOINT_LIMIT`, `DEV_AUTH`, `TRUST_PROXY`, `ADMIN_GITHUB_LOGINS`.

Tests use `DEV_AUTH=1` and generated secrets; production values come from the
deployment environment. Docker Compose reads them from `.env` on the VPS.

## Do / Don't

- Do keep the redirect independent, fast and correct before adding features.
- Do write the raw hit even when bot detection or dedupe marks it.
- Do keep `AGENTS.md`, `DESIGN.md` and `docs/` current when boundaries move.
- Do prefer one clear module over a clever abstraction.
- Don't add scheduled or automatic target switching - repointing is always an
  owner action.
- Don't proxy or mirror target content; the visitor goes straight to the target.
- Don't add a second database, queue or process for v1.
- Don't trust a user-agent without labeling it best-effort; never delete raw rows.
- Don't store IP addresses, even "temporarily", in logs or tables.
