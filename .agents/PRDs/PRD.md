# Repoint - Product Requirements Document

| Field | Value |
|---|---|
| Status | Draft v0.1 |
| Date | 2026-12-16 |
| Owner | h |
| Domain | `repoint.techa.pro` (wildcard DNS already points at the VPS) |
| Deployment | Docker Compose on a single VPS, Caddy for automatic HTTPS |

---

## 1. Executive Summary

Repoint is a self-hosted, platform-agnostic link service for hackathon teams and developers. Every submission gets one stable short URL - for example `https://repoint.techa.pro/acme-demo` - that always redirects directly to whatever target its owner currently configured: an unlisted YouTube video, a Google Drive file, a Loom recording, or any other URL. When the video changes, the owner *repoints* the link. The URL submitted to the judges never changes.

What separates Repoint from a generic shortener is the repointing event. Every target change creates a new immutable target version, and every hit is recorded against the version that was live at that moment. The dashboard can therefore answer the question that actually matters: *did someone click, and did they see the old video or the new one?* Target changes are health-checked before they go live, versioned, and kept in an audit history.

The MVP is a single-user SaaS-style product: anyone can sign up with GitHub, create one free link, and repoint it up to three times. It runs as a small Docker Compose stack (Caddy + application + SQLite volume), stores no raw IP addresses, and ships with the runbook, backup/restore procedure, and uptime-check recipe needed to operate it on one VPS.

**MVP goal:** a deployed, dependable service where a hackathon participant can create a link, repoint it safely, and see honest before/after-swap click evidence - without the operator touching the server.

---

## 2. Mission

**Mission:** the submission link you share once, pointing at whatever is current.

**Core principles:**

1. **Stable by default.** The public URL never changes because a target did. Repointing is a first-class operation, not an edit buried in a settings page.
2. **Evidence over vibes.** The raw per-hit log is the source of truth; the dashboard is a derived view that must reconcile against it.
3. **Honest analytics.** Bots are labeled, not silently deleted. Every metric states what it can and cannot conclude.
4. **Repoint safely.** Never serve a stale target after a swap, never break a live link with a dead target, never lose the history of what pointed where.
5. **Self-hostable.** One Compose stack, SQLite, no external services beyond GitHub OAuth. Another team can deploy it from the docs.
6. **Privacy-minimal.** No raw IPs, short retention, salted hashes for dedupe and rate limiting.

---

## 3. Target Users

**Primary - hackathon participant (developer).**
Comfortable with GitHub, short links, and dashboards. Their pain: they submitted a URL, then the video changed (re-recorded demo, new upload, Drive permission fix) and they cannot resubmit. They need a link they can update at 2 a.m. and some idea of whether judges saw the new version.

**Secondary - hackathon organizer.**
Shares many links, wants a submission URL that never dies, and wants to know whether a link was clicked before or after a deadline without surveilling anyone.

**Secondary - self-hosting developer.**
Wants a small, auditable service they can run on their own VPS with Docker, back up, restore, and hand to another team. Values raw data export over a polished marketing dashboard.

**Key needs:** sign in without another password; create and repoint in seconds; confidence that returning visitors get the new target; honest click data split by target version; no operational babysitting.

**Non-users for v1:** enterprise teams needing SSO/RBAC, marketers needing campaign tooling, anyone needing scheduled/automatic switching (explicitly out of scope by design).

---

## 4. MVP Scope

### Core Functionality

- [x] GitHub OAuth signup, login, logout (open signup, no invite required)
- [x] Create a link with a chosen slug and a target URL
- [x] Owner dashboard and per-link detail page
- [x] Repoint a link to a new target, with immutable version history
- [x] Free-plan limits: one active free link per account, three repoints per link
- [x] QR code for each link (SVG/PNG download)
- [x] Optional per-link expiry date

### Tracking & Evidence

- [x] Per-hit raw log: timestamp, method, path, status, user-agent, referer, coarse device, target version, bot label, salted visitor hash
- [x] Bot/crawler/preview-unfurler labeling from tested user-agent rules
- [x] Dedupe window (same visitor hash + link within 30 s = one click, raw hit retained)
- [x] Dashboard: clicks over time with vertical markers at each target swap
- [x] Target-change history (who, when, old -> new, health result)
- [x] CSV and JSON raw-hit export
- [x] Documentation of what the analytics can and cannot conclude

### Reliability, Privacy & Safety

- [x] Direct 302 redirect with `no-store` cache headers (never 301/308)
- [x] Target health check before and after a swap (private, deleted, non-2xx warnings)
- [x] `/healthz` endpoint for external uptime monitoring
- [x] Persistent SQLite volume, `restart: unless-stopped`, survives container restart, reboot and redeploy
- [x] Backup and restore scripts plus a tested restore procedure
- [x] No raw IP storage; daily-rotated salted hashes; 30-day hit retention job
- [x] Session security, CSRF protection, rate limiting, server-side limit enforcement

### Deployment & Docs

- [x] Docker Compose stack (Caddy + app) on `repoint.techa.pro`
- [x] Automatic HTTPS via Caddy (HTTP-01; wildcard DNS already resolves)
- [x] External uptime check recipe
- [x] Deploy, use, backup/restore and second-team onboarding docs

### Out of Scope (v1)

- [ ] Teams, collaborator invites, ownership transfer, per-link edit tokens
- [ ] Payments / Stripe checkout (limits are enforced; "upgrade" is a placeholder)
- [ ] Scheduled or automatic target switching (excluded by design - repointing is always owner-initiated)
- [ ] Password-protected links
- [ ] Per-user custom domains
- [ ] Public API keys / third-party API
- [ ] Email notifications
- [ ] Admin web UI (operator uses CLI scripts instead)
- [ ] Geo analytics, raw IP storage, third-party analytics
- [ ] Customizable link previews / social cards
- [ ] Multi-region or high-availability deployment

---

## 5. User Stories

### Primary

1. **As a hackathon participant,** I want to create a short link for my submission, so that the URL I share stays the same even when my video changes.
   - Example: `repoint.techa.pro/acme-demo` -> `https://youtu.be/abc123`.
2. **As a team lead,** I want to repoint my link in seconds when I upload a new demo, so judges always open the latest version.
3. **As a developer,** I want to sign in with GitHub, so I do not manage another password.
4. **As a link owner,** I want to see clicks before and after each swap, so I know whether people saw the old video or the new one.
   - Example: chart shows v1 live from 10:00-14:00 with 42 clicks, v2 after 14:00 with 17.
5. **As a link owner,** I want a warning if my new target is private, deleted, or non-2xx, so I do not break my submission with a bad swap.
6. **As a privacy-conscious user,** I want no raw IPs stored, so my analytics do not become surveillance.
7. **As a participant sharing a link in chat,** I want the link to look normal in Slack/Discord/WhatsApp previews, and I want to know when a preview may be stale.
8. **As another developer,** I want docs and a Compose file, so I can self-host my own instance for my team.

### Technical

9. **As the operator,** I want the service to survive a container restart, a Docker daemon restart, and a redeploy with all links and hits intact, so one VPS is dependable enough.
10. **As the operator,** I want a `/healthz` endpoint and an uptime-check recipe, so an external monitor can page me when the redirect path dies.
11. **As the maintainer,** I want the redirect path isolated from analytics writes, so a slow database never turns a redirect into an error.

---

## 6. Core Architecture & Patterns

### 6.1 Stack decision (gated by evidence)

The final stack is decided by a Phase 0 bake-off, not by assumption. Candidates: **Shlink**, **Kutt**, **YOURLS**, and a **bespoke service**. Each is run locally under Docker and measured on: redirect status/headers/latency, whether destination editing is genuinely supported, what is recorded per hit, bot handling, restart persistence, and how much custom code the Repoint-specific features (repoint limits, version-aware analytics, health checks, GitHub OAuth) would require.

Provisional prior (to be confirmed or rejected): a bespoke stack - **Caddy 2 + Fastify/TypeScript + SQLite** - because none of the three OSS shorteners ships repoint versioning, swap-aware analytics, per-link health checks, or the free/repoint limit model, so a custom layer is needed regardless; and one SQLite container is less to operate than Postgres/MySQL + API + web client. If the bake-off shows an OSS option covers the core with less total effort, this PRD's stack section is revised before implementation.

### 6.2 System diagram

```
Browser / link-preview bot
        |
        v
   Caddy  (TLS termination, HTTP->HTTPS, no access logs by default)
        |
        v
   Repoint app (Fastify, :3000)
     |         |                 |
     |         |                 +--> GitHub OAuth (login only, read:user)
     |         +--------------------> SQLite (WAL) on a named volume
     +------------------------------> 302 Location: target URL
```

### 6.3 Repository structure (proposed)

```
Repoint/
  .agents/PRDs/PRD.md
  docker-compose.yml
  Caddyfile
  .env.example
  Dockerfile
  src/
    server.ts            # Fastify bootstrap
    config.ts            # env parsing + validation
    db/                  # schema, migrations, queries
    auth/                # GitHub OAuth, sessions, CSRF
    links/               # create, repoint, limits, versions
    redirect/            # hot path handler
    hits/                # raw logging, bot rules, dedupe, retention
    health/              # target health checks per platform
    dashboard/           # server-rendered pages + minimal client JS
    api/                 # JSON endpoints
  public/                # css, tiny chart script, icons
  scripts/
    backup.sh
    restore.sh
    admin.ts             # operator escape hatch (reset limits, list links)
  tests/
    unit/
    integration/
    e2e/                 # Playwright: returning-visitor post-swap test
  docs/
    DEPLOY.md
    RUNBOOK.md
    ANALYTICS.md
    ONBOARDING.md
```

### 6.4 Data model

| Table | Purpose | Key columns |
|---|---|---|
| `users` | GitHub accounts | `id`, `github_id`, `login`, `name`, `avatar_url`, `plan` (`free`), `created_at` |
| `sessions` | Server-side sessions | `id` (hashed token), `user_id`, `expires_at`, `created_at` |
| `links` | One stable short URL | `id`, `user_id`, `slug` (unique), `active_target_id`, `repoint_count`, `expires_at`, `deleted_at`, `created_at` |
| `link_targets` | Immutable target versions | `id`, `link_id`, `version`, `target_url`, `created_by`, `created_at`, `health_status`, `health_detail`, `health_checked_at` |
| `hits` | Append-only raw log | `id`, `link_id`, `target_id`, `ts`, `method`, `path`, `status`, `user_agent`, `referer`, `device_class`, `bot_name`, `visitor_hash`, `is_duplicate` |
| `events` | Audit trail | `id`, `link_id`, `user_id`, `type`, `payload_json`, `created_at` |
| `schema_migrations` | Migration bookkeeping | `version`, `applied_at` |

Indexes: `links(slug)`, `hits(link_id, ts)`, `hits(target_id)`, `link_targets(link_id, version)`, `sessions(expires_at)`.

### 6.5 Redirect hot path

1. Parse slug, look up the link and its active target (single indexed query, cached in memory with invalidation on repoint).
2. Respond `302` with `Location: <target>` and the no-cache header set.
3. Insert the hit (synchronous insert is acceptable at this scale; if measured latency demands it, queue in memory with a batched writer and a shutdown flush).

### 6.6 Key patterns

- **Versioned targets, never mutated.** A repoint inserts a new `link_targets` row and flips `links.active_target_id` in one transaction; `hits.target_id` preserves what was live.
- **Append-only hits, derived aggregates.** Dashboard numbers are SQL over `hits`; nothing is pre-aggregated without the ability to recompute.
- **Server-side limits.** Free-link allowance and repoint counts are enforced in the service layer, not the UI.
- **Idempotent migrations** run at container start.
- **One process, one writer.** SQLite WAL with a single app container; no horizontal scaling in v1.
- **No raw IP anywhere.** Including Caddy access logs (disabled by default; if enabled, client IP must be filtered out).

### 6.7 Redirect header decision

Use `302 Found` with:

```
cache-control: no-store, no-cache, must-revalidate, max-age=0, private
pragma: no-cache
expires: 0
```

Never `301`/`308`: permanent redirects are what leave a returning visitor stuck on an old target. This exact header set is verified in a real browser that visited the link *before* a swap (see success criteria). Link-preview unfurlers cache previews on their own side; that is outside server control and is documented rather than "fixed".

---

## 7. Tools/Features

### 7.1 Authentication & accounts

- GitHub OAuth app, scope `read:user` only. Callback `https://repoint.techa.pro/auth/github/callback` (configurable for local dev).
- Open signup: any GitHub account can sign in and create.
- Server-side sessions in SQLite; `HttpOnly`, `Secure`, `SameSite=Lax` cookie; CSRF token required on all mutations.
- Logout destroys the session row. Sessions expire after 30 days of inactivity.
- Local development uses a dev-login bypass (`DEV_AUTH=1`, never enabled in production).

### 7.2 Link creation

- Slug: 3-40 chars, `[a-z0-9-]`, no leading/trailing hyphen, case-insensitive unique; default random 8-char slug. Reserved list (`healthz`, `auth`, `api`, `dashboard`, `admin`, `static`, `favicon`, `manage`, `login`, `logout`, ...).
- Target: `http(s)` only, max 2048 chars; reject `javascript:`, `data:`, and other schemes.
- Optional expiry date (UTC).
- Free plan: at most one active link per account. Deleting the free link frees the slot; every link still gets only three repoints regardless.
- Rate limit: e.g. 10 creations per account per hour (configurable).

### 7.3 Repointing & limits

- Repoint = enter new target -> health check -> confirm (shows check result) -> new version + audit event.
- `repoint_count` increments per successful change; creation does not count. Limit 3 per link on the free plan.
- UI shows "N of 3 repoints left" and a warning before the final repoint.
- After the limit: the link keeps redirecting to its last target; the edit form is disabled with an upgrade placeholder.
- The same target cannot be repointed twice in a row (no-op rejected).

### 7.4 Redirect behavior

- `GET|HEAD /:slug` -> 302 with no-store headers; HEAD returns headers and no body.
- Unknown slug -> 404 page; expired -> 410 page; deleted -> 404/410.
- Direct redirect only: no holding page, no meta-refresh, no JS, no scheduled switching.
- Target bytes are never proxied; the visitor goes straight to the platform.

### 7.5 Target health checks

- Runs before a swap (required) and right after (recorded), plus a daily re-check for active links.
- Platform-aware, cookie-less, 10 s timeout, browser-like UA (never a bot UA):
  - **YouTube:** oEmbed endpoint; 200 = reachable, 401/403 = private, 404 = deleted.
  - **Google Drive:** cookie-less GET following redirects; 200 = public; final host `accounts.google.com` = restricted; 403/404 reported.
  - **Loom:** GET; 200 ok, 403/404 flagged.
  - **Generic:** HEAD then ranged GET; 2xx/3xx-to-non-login = ok; non-2xx, timeout, or login wall = warn/error.
- Result stored per target version (`ok` / `warn` / `error` + detail) and shown in history. A warning does not block the swap by default; it requires explicit confirmation.

### 7.6 Hit logging, bot labeling & dedupe

- Recorded per hit: timestamp (UTC), method, path, status, user-agent, referer, coarse device (`mobile`/`tablet`/`desktop`/`bot`), target version, bot name, truncated HMAC visitor hash, duplicate flag.
- **No IP.** `visitor_hash = HMAC-SHA256(daily_salt, ip + ua_family)[:16]`; salt derived from a server secret + UTC date and never stored, so hashes cannot be linked across days. Documented consequence: cross-day unique visitors are not computable.
- **Bot rules:** ordered, named regex list (Slackbot-LinkExpanding, Discordbot, Twitterbot/X, facebookexternalhit, WhatsApp, TelegramBot, Googlebot, Bingbot, Applebot, LinkedInBot, Pinterest, Embedly/Iframely, generic `bot|crawler|spider|preview`). Rules only label; hits are never discarded. Rules are validated against captured real UA strings before shipping.
- **Dedupe:** same `visitor_hash` + link within 30 s marks later hits `is_duplicate=1`. Raw rows are retained; click counts exclude duplicates.
- **Honest limits (documented in `docs/ANALYTICS.md`):**
  - A click does not prove a human watched the video - it proves an HTTP request reached the redirect.
  - UA is self-reported: bots can look human and humans can look like bots; labels are best-effort.
  - In-app browsers and chat previews may fetch links with no human involved.
  - Chat platforms cache previews; a preview may show an old title/image after a swap even though the click goes to the new target.
  - Without IPs, "unique visitor" is a same-day approximation only.
- **Retention:** daily job deletes hits older than `RETENTION_DAYS` (default 30).

### 7.7 Dashboard & export

- Link list: slug, current target (truncated), repoints left, health badge, total human clicks.
- Link detail: line/step chart of human clicks over time with a vertical marker and label at each swap; stacked option for bot hits and duplicates; target-history table (version, target, health, who, when); raw-hit table with filters (date range, bot/human, version); CSV/JSON export of the filtered raw log.
- Empty states explain what a click does and does not mean.

### 7.8 QR & expiry

- QR SVG + PNG for the short URL, downloadable.
- Expiry: owner-set date; after expiry the redirect becomes 410 with a simple page; the dashboard marks it expired.

### 7.9 Operator features

- `/healthz`: 200 JSON `{ok, db, version, uptime}` when the DB is reachable; 503 otherwise.
- `scripts/backup.sh`: SQLite online backup + gzip to a host path; retention 14 daily + 8 weekly.
- `scripts/restore.sh`: restore into a stopped stack, verified against a scratch volume.
- `scripts/admin.ts`: list links, reset a user's repoints/limit (support escape hatch, no web UI).
- Structured app logs (JSON) without IPs, secrets, tokens, or full user-agents by default.

---

## 8. Technology Stack

Provisional, pending the Phase 0 bake-off:

| Layer | Choice | Notes |
|---|---|---|
| Edge / TLS | Caddy 2.x | Automatic HTTPS via HTTP-01; wildcard DNS already resolves; no DNS API needed |
| App | Node.js 22 LTS + TypeScript + Fastify | Single process; async; small footprint |
| Validation | Zod | Env + request bodies |
| DB | SQLite (WAL) + `better-sqlite3` | One file on a named volume; online backup |
| Migrations | Small SQL migration runner | Idempotent at boot |
| Auth | GitHub OAuth App + DB sessions | `read:user` scope only |
| Templates | Server-rendered (EJS) + minimal vanilla JS | No SPA build step |
| Charts | Hand-rolled SVG or a tiny chart lib | Derived from the raw hits API |
| QR | `qrcode` npm | SVG + PNG |
| Tests | Vitest (unit/integration), Playwright (real-browser cache test) | |
| Deployment | Docker + Docker Compose v2 | Caddy + app + volumes |
| Uptime | Any external monitor (UptimeRobot/BetterStack/healthchecks.io) | Hits `/healthz` |

Rejected unless the bake-off overturns it: Postgres/MySQL (no need at this scale), a frontend SPA framework (dashboard is simple), any third-party analytics, any service that stores raw IPs.

---

## 9. Security & Configuration

### 9.1 Authentication & authorization

- Every mutation checks session ownership of the link; slugs are not capabilities.
- GitHub OAuth `state` parameter; callback validates state and exchanges the code server-side.
- CSRF token on forms; JSON API requires the same session + CSRF header.
- Rate limits: creation per account, auth attempts per hashed IP, redirect path is intentionally unlimited.

### 9.2 Configuration (`.env`)

| Variable | Purpose | Default |
|---|---|---|
| `BASE_URL` | Public origin | `https://repoint.techa.pro` |
| `PORT` | App port | `3000` |
| `DATABASE_PATH` | SQLite file | `/data/repoint.db` |
| `GITHUB_CLIENT_ID` / `GITHUB_CLIENT_SECRET` | OAuth app | required |
| `SESSION_SECRET` | Cookie/session signing | required (32+ random bytes) |
| `IP_HASH_SECRET` | Salt source for visitor hashes | required |
| `RETENTION_DAYS` | Hit retention | `30` |
| `FREE_LINK_LIMIT` | Active links on free plan | `1` |
| `FREE_REPOINT_LIMIT` | Repoints per link | `3` |
| `TRUST_PROXY` | Behind Caddy | `1` |
| `DEV_AUTH` | Local dev login bypass | `0` |
| `ADMIN_GITHUB_LOGINS` | Operator escape hatch | empty |

### 9.3 Privacy

- No raw IPs in the DB, app logs, or Caddy logs. Caddy access logging is off by default; if enabled it must redact `client_ip`.
- User-agent and referer are stored for `RETENTION_DAYS` because bot labeling and debugging require them; users are told this on the analytics page.
- Export is owner-only.

### 9.4 Security scope

**In scope:** authn/authz, CSRF, XSS-safe rendering of user-supplied URLs and UAs, open-redirect abuse is inherent to the product (only owner-configured targets are served), rate limiting, secret handling, dependency hygiene, SQLite file permissions.

**Out of scope for v1:** enterprise SSO/RBAC, SOC2, WAF, DDoS mitigation beyond what the VPS/Caddy provides, malware/phishing scanning of targets (documented; abuse contact in docs).

### 9.10 Deployment considerations

- Ports 80/443 open; Caddy is the only public process; app is not published on the host.
- Named volumes: `app_data` (SQLite), `caddy_data`, `caddy_config`.
- `restart: unless-stopped` on both services; Compose healthcheck on the app.
- Redeploy: `docker compose up -d --build` with migrations at boot; no data loss.

---

## 10. API Specification

All JSON endpoints require a session cookie; mutations also require `X-CSRF-Token`. The redirect path is public.

| Method | Path | Purpose | Auth |
|---|---|---|---|
| GET/HEAD | `/:slug` | 302 to active target | public |
| GET | `/healthz` | Liveness + DB check | public |
| GET | `/auth/github` | Start OAuth | public |
| GET | `/auth/github/callback` | OAuth callback | public |
| POST | `/logout` | Destroy session | session + CSRF |
| GET | `/dashboard` | Link list (HTML) | session |
| GET | `/links/:slug` | Link detail (HTML) | owner |
| POST | `/api/links` | Create link | session + CSRF |
| PATCH | `/api/links/:slug/target` | Repoint | owner + CSRF |
| DELETE | `/api/links/:slug` | Soft-delete | owner + CSRF |
| GET | `/api/links/:slug/hits.csv` | Raw export | owner |
| GET | `/api/links/:slug/hits.json` | Raw export | owner |
| GET | `/api/links/:slug/qr.svg` | QR | owner |

**Create link**

```http
POST /api/links
Content-Type: application/json
X-CSRF-Token: <token>

{ "slug": "acme-demo", "targetUrl": "https://youtu.be/abc123", "expiresAt": null }
```

```http
HTTP/1.1 201 Created

{
  "slug": "acme-demo",
  "shortUrl": "https://repoint.techa.pro/acme-demo",
  "activeTarget": { "version": 1, "url": "https://youtu.be/abc123", "health": "ok" },
  "repointsRemaining": 3
}
```

**Repoint**

```http
PATCH /api/links/acme-demo/target
{ "targetUrl": "https://youtu.be/def456", "confirmWarning": false }
```

Errors: `400` invalid URL, `401` not signed in, `403` not owner, `404` unknown link, `409` repoint limit reached, `422` health warning requires `confirmWarning: true`, `429` rate limited.

**Raw hit (export row)**

```json
{
  "ts": "2026-12-16T14:03:11Z",
  "method": "GET",
  "path": "/acme-demo",
  "status": 302,
  "ua": "Mozilla/5.0 (iPhone; CPU iPhone OS 18_1 like Mac OS X) ...",
  "referer": "https://news.ycombinator.com/",
  "device": "mobile",
  "bot": null,
  "target_version": 2,
  "visitor_hash": "9f2c1e7a4b8d0c33",
  "duplicate": false
}
```

---

## 11. Success Criteria

**MVP success:** a hacker can sign up, create a link, repoint it, and read honest before/after click data on the deployed instance; the operator can restart, reboot, redeploy, back up, and restore it without losing a link or a hit.

### Functional

- [ ] Signup/login via GitHub works on the deployed domain; logout invalidates the session.
- [ ] Create link with custom slug; duplicate/reserved/invalid slugs rejected with clear errors.
- [ ] Repoint creates a new version and flips the active target atomically; history shows all versions.
- [ ] Limit: second active free link blocked; fourth repoint blocked; link still redirects; warning before the third.
- [ ] Deleting the free link frees the slot; a new link still gets only three repoints.
- [ ] QR downloads; expiry returns 410 after the date.
- [ ] Dashboard human-click total equals the raw log filtered by `bot is null AND duplicate = 0` on a synthetic dataset (exact reconciliation).
- [ ] Bot-labeled hits match the synthetic labeled set (rules tested against captured UA strings).
- [ ] Raw export contains every hit, including bots and duplicates.

### Quality indicators (measured, not assumed)

- [ ] Redirect `p95` < 50 ms server-side under 100 rps synthetic load on the VPS (or local staging figure reported if VPS is unavailable).
- [ ] Returning visitor in a real browser reaches the **new** target after a swap - tested in a browser that loaded the link *before* the swap, not a fresh session.
- [ ] `302` + no-store headers captured before/after a swap (raw `curl -I` output archived).
- [ ] No raw IP appears in DB or logs under a full request sweep (`grep` evidence).
- [ ] Container restart, Docker daemon restart, and redeploy preserve links and hits.
- [ ] Backup restored into a fresh volume yields identical link and hit counts.
- [ ] Unfurl tests (Slack, Discord, WhatsApp, Telegram - real clients if available, otherwise their bot UAs) show the target is reached and previews are documented.
- [ ] `/healthz` returns 503 when the DB is unavailable, 200 otherwise.

### Needs an outside witness (documented as pending until done)

- [ ] A person on another network/device clicks the link before and after a swap and lands on the correct target each time.
- [ ] A second team onboards and updates its own link from the docs alone, unaided.
- [ ] External uptime and SSL checks stay green for 24-72 hours on the deployed instance.

Caveats for target platforms: YouTube may show a consent/interstitial page in some regions; Drive links can require sign-in even when "public" for some file types; Loom or other platforms may block third-party health checks or previews. These are surfaced by the health check and documented, not hidden.

---

## 12. Implementation Phases

### Phase 0 - Discovery & stack bake-off

**Goal:** evidence before architecture.

- [ ] Probe real target URLs logged-out (YouTube oEmbed/HEAD, Drive cookie-less, Loom, generic)
- [ ] Stand up Shlink, Kutt, YOURLS and a throwaway bespoke prototype under local Docker
- [ ] Measure redirect status/headers/latency, destination editing, per-hit records, bot handling, restart persistence
- [ ] Test post-swap caching in a real browser; probe unfurler UAs
- [ ] Reconcile one tool's dashboard against its raw log on synthetic traffic
- [ ] Write a one-page decision record and update this PRD's stack section

**Validation:** decision record cites measured numbers; the losing options have a concrete reason.

### Phase 1 - Core service

**Goal:** the repointable link works end to end.

- [ ] Scaffold app, config, migrations, SQLite schema
- [ ] GitHub OAuth + sessions + CSRF (+ dev bypass)
- [ ] Create link, slug rules, redirect hot path with no-store headers
- [ ] Target versions, repoint flow, server-side limits
- [ ] Health checks (platform-aware) before/after swap
- [ ] `/healthz`

**Validation:** raw `curl -I` shows 302 + no-store; repoint without restart; limit enforcement tested at the API and DB level.

### Phase 2 - Analytics & dashboard

**Goal:** answer "who saw which version".

- [ ] Hit logging with target version, device, bot labels, salted hash, dedupe
- [ ] Tested bot rule set from captured UAs
- [ ] Dashboard chart with swap markers, target history, filters
- [ ] CSV/JSON export
- [ ] Reconciliation test: dashboard vs raw log on a synthetic human+bot dataset
- [ ] Retention job

**Validation:** exact reconciliation on the synthetic set; bot labels reviewed hit by hit; no IPs present.

### Phase 3 - Hardening, extras, deployment & docs

**Goal:** dependable on one VPS and usable by another team.

- [ ] QR + expiry
- [ ] Rate limits, security headers, XSS-safe rendering
- [ ] Compose + Caddyfile + automatic HTTPS
- [ ] Backup/restore scripts and a tested restore
- [ ] Restart / daemon-restart / redeploy survival tests
- [ ] Playwright returning-visitor post-swap test; unfurler tests
- [ ] External uptime recipe; latency measurement
- [ ] DEPLOY / RUNBOOK / ANALYTICS / ONBOARDING docs

**Validation:** the success-criteria checklist above, each item linked to an artifact (header dump, log excerpt, screenshot, test output).

Rough sizing: Phase 0 half a day, Phase 1 one day, Phase 2 one to two days, Phase 3 one day - small enough for a single developer, large enough that each phase has observable evidence.

---

## 13. Future Considerations

- Paid plans and Stripe checkout (limits already abstracted as plan fields).
- Teams: collaborator invites by GitHub username, ownership transfer.
- Public API keys for programmatic repointing (e.g. CI uploads a new demo and repoints automatically - still owner-initiated, never scheduled).
- Password-protected links and per-link custom domains.
- Email/Discord/Slack notification when a target's health check fails.
- Optional geo or ASN aggregates without storing IPs.
- Admin web UI.
- Postgres adapter if a multi-instance deployment is ever needed.
- Import/export of links between instances (another team taking their data with them).

Explicitly not planned: scheduled or automatic switching, proxying video bytes, storing raw IPs.

---

## 14. Risks & Mitigations

| # | Risk | Mitigation |
|---|---|---|
| 1 | **Link-preview unfurlers cache the old preview** after a swap (Slack/Discord/WhatsApp show stale title/thumbnail) | Cannot be fixed server-side. Document it, test unfurlers, use no-store, and tell users the click always goes to the new target even if the preview looks old. |
| 2 | **Real-browser caching of an old target** | Never 301/308; explicit no-store header set; Playwright test in a browser that visited before the swap. |
| 3 | **Dead/private target breaks a live submission** | Health check before and after every swap, daily re-check, warning badges, explicit confirmation for warnings. |
| 4 | **Bot traffic inflates clicks and misleads users** | Labeled (not deleted) bot hits, tested UA rules, dedupe window, honest analytics doc, dashboard default shows humans only with a toggle. |
| 5 | **Single VPS failure (disk, reboot, host loss)** | SQLite volume, restart policy, nightly backups with offsite copy runbook, restore tested, external uptime check. |
| 6 | **Platform quirks** (YouTube consent pages, Drive sign-in walls, Loom blocking) | Platform-aware health checks, documented caveats, visible warn status instead of a false "ok". |
| 7 | **Open-signup abuse** (spam/phishing links) | Rate limits, reserved slugs, abuse contact, no raw IPs retained; v1 accepts this trade-off as a dev tool. |
| 8 | **OAuth misconfiguration** on deploy | Exact callback URL documented; `/healthz` surfaces missing config as a startup failure, not a mystery 500. |

---

## 15. Appendix

### A. Decisions already made (from the product conversation)

| Question | Decision |
|---|---|
| Team/collaborator setup | No - single-user accounts in v1 |
| Signup | Open, GitHub OAuth |
| Free limits | One active free link; 3 repoints per link; creation does not count |
| Delete behavior | Deleting the free link frees the slot; each link still gets 3 repoints |
| Payments | None in v1; upgrade placeholder |
| After the repoint limit | Link keeps redirecting; edits blocked; warning before the last repoint |
| Extras | QR code + expiry |
| Domain | `repoint.techa.pro` (wildcard DNS to VPS) |
| Deployment | Docker Compose on the VPS |

### B. Defaults still open (proposed in this PRD)

| Question | Default |
|---|---|
| Unfurler testing | Real clients if access is available; otherwise bot UA simulation |
| IP logging | None; daily-rotated salted hash only; 30-day hit retention |
| Stack | Bespoke prior, decided by the Phase 0 bake-off |

### C. Target health-check matrix

| Platform | Check | OK | Warn / Error |
|---|---|---|---|
| YouTube | `oembed?url=...` | 200 | 401/403 private, 404 deleted |
| Google Drive | Cookie-less GET, follow redirects | 200 file page | final host `accounts.google.com` restricted; 403; 404 |
| Loom | GET | 200 | 403 private, 404 deleted |
| Generic | HEAD, then ranged GET | 2xx/3xx non-login | non-2xx, timeout, login wall |

### D. Evidence to archive during implementation

- `curl -I` redirect headers before and after a swap
- Playwright trace/screenshot: returning browser reaches the new target
- Unfurl bot request/response excerpts
- Restart / daemon-restart / redeploy logs with link+hit counts before and after
- Backup checksum and restored counts
- Dashboard-vs-raw-log reconciliation output on the synthetic dataset
- Latency summary (p50/p95) and uptime monitor screenshot
