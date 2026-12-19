import { randomBytes } from 'node:crypto';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import type { FastifyInstance } from 'fastify';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { buildApp } from '../../src/app.js';
import { ANALYTICS_KINDS, type AnalyticsKind } from '../../src/dashboard/analytics/filters.js';
import { loadAnalyticsSection } from '../../src/dashboard/analytics/section.js';
import { createSession } from '../../src/auth/session.js';
import { loadConfig, type Config } from '../../src/config.js';
import { openDb, type Db } from '../../src/db/client.js';
import { migrate } from '../../src/db/migrate.js';
import type { CheckFn } from '../../src/health/types.js';
import { csrfHeaders } from '../helpers/csrf.js';
import { seedInstant } from '../helpers/seed-time.js';

let dir: string;
let db: Db;
let app: FastifyInstance;
let config: Config;

interface SeededLink {
  linkId: number;
  v1: number;
  v2: number;
}

type HitKind = 'human' | 'bot' | 'duplicate';

/** The mono timestamp label the page prints (`formatTimestamp`). */
function stamp(iso: string): string {
  const date = new Date(iso);
  const pad = (part: number): string => String(part).padStart(2, '0');
  return (
    `${date.getUTCFullYear()}-${pad(date.getUTCMonth() + 1)}-${pad(date.getUTCDate())} ` +
    `${pad(date.getUTCHours())}:${pad(date.getUTCMinutes())} UTC`
  );
}

const V1_CREATED = seedInstant(2, 10);
const V2_CREATED = seedInstant(1, 15);
const V2_DAY = V2_CREATED.slice(0, 10);

function testConfig(databasePath: string): Config {
  return loadConfig({
    NODE_ENV: 'test',
    DATABASE_PATH: databasePath,
    BASE_URL: 'http://localhost:3000',
    SESSION_SECRET: randomBytes(32).toString('hex'),
    IP_HASH_SECRET: randomBytes(32).toString('hex'),
    DEV_AUTH: '1',
    FREE_REPOINT_LIMIT: '3',
    FREE_LINK_LIMIT: '10',
  });
}

async function devCookie(): Promise<string> {
  const response = await app.inject({ method: 'GET', url: '/dev-login' });
  expect(response.statusCode).toBe(302);
  const setCookie = response.headers['set-cookie'];
  const raw = Array.isArray(setCookie) ? setCookie[0] : setCookie;
  if (!raw) throw new Error('dev-login did not set a cookie');
  return raw.split(';')[0] ?? '';
}

function userCookie(githubId: string, login: string): string {
  const row = db
    .prepare('INSERT INTO users (github_id, login) VALUES (?, ?) RETURNING id')
    .get(githubId, login) as { id: number };
  return `repoint_session=${createSession(db, row.id, config.sessionSecret).token}`;
}

async function createLink(cookie: string, slug: string, targetUrl = 'https://example.com/a'): Promise<void> {
  const response = await app.inject({
    method: 'POST',
    url: '/api/links',
    headers: { ...(await csrfHeaders(app, cookie)), 'content-type': 'application/json' },
    payload: { slug, targetUrl },
  });
  expect(response.statusCode, response.body).toBe(201);
}

async function repoint(cookie: string, slug: string, targetUrl: string): Promise<void> {
  const response = await app.inject({
    method: 'PATCH',
    url: `/api/links/${slug}/target`,
    headers: { ...(await csrfHeaders(app, cookie)), 'content-type': 'application/json' },
    payload: { targetUrl },
  });
  expect(response.statusCode, response.body).toBe(200);
}

function linkTargets(slug: string): { linkId: number; v1: number; v2: number } {
  const rows = db
    .prepare(
      `SELECT l.id AS linkId, t.id AS targetId, t.version
       FROM links l JOIN link_targets t ON t.link_id = l.id
       WHERE l.slug = ? ORDER BY t.version`,
    )
    .all(slug) as { linkId: number; targetId: number; version: number }[];
  const first = rows[0];
  const second = rows[1];
  if (!first || !second) throw new Error(`link ${slug} needs two target versions`);
  return { linkId: first.linkId, v1: first.targetId, v2: second.targetId };
}

function insertHit(linkId: number, targetId: number, ts: string, kind: HitKind): void {
  db.prepare(
    'INSERT INTO hits (link_id, target_id, ts, bot_name, is_duplicate) VALUES (?, ?, ?, ?, ?)',
  ).run(linkId, targetId, ts, kind === 'bot' ? 'Slackbot-LinkExpanding' : null, kind === 'duplicate' ? 1 : 0);
}

/**
 * 10 human, 3 bot and 2 duplicates across two versions at known timestamps:
 * v1 has 4 human + 1 bot on Jan 1, v2 has 6 human + 2 bot + 2 duplicates on Jan 2.
 */
async function seedDataset(slug = 'acme-demo'): Promise<SeededLink> {
  const cookie = await devCookie();
  await createLink(cookie, slug);
  await repoint(cookie, slug, 'https://example.com/b');
  const ids = linkTargets(slug);
  db.prepare('UPDATE link_targets SET created_at = ? WHERE id = ?').run(V1_CREATED, ids.v1);
  db.prepare('UPDATE link_targets SET created_at = ? WHERE id = ?').run(V2_CREATED, ids.v2);

  for (let i = 0; i < 4; i += 1) insertHit(ids.linkId, ids.v1, seedInstant(2, 10, 5), 'human');
  insertHit(ids.linkId, ids.v1, seedInstant(2, 11, 5), 'bot');
  for (let i = 0; i < 6; i += 1) insertHit(ids.linkId, ids.v2, seedInstant(1, 15, 5), 'human');
  for (let i = 0; i < 2; i += 1) insertHit(ids.linkId, ids.v2, seedInstant(1, 16, 5), 'bot');
  for (let i = 0; i < 2; i += 1) insertHit(ids.linkId, ids.v2, seedInstant(1, 17, 5), 'duplicate');
  return ids;
}

function detail(cookie?: string, slug = 'acme-demo', query = '') {
  return app.inject({
    method: 'GET',
    url: `/links/${slug}${query}`,
    headers: cookie ? { cookie } : {},
  });
}

/** The rendered value of one filter input, by id. */
function inputValue(body: string, id: string): string | undefined {
  return new RegExp(`id="${id}"[\\s\\S]*?value="([^"]*)"`).exec(body)?.[1];
}

/** One dashboard row's markup, so an assertion cannot pass on a neighbouring row. */
function rowFor(body: string, slug: string): string {
  const start = body.indexOf(`data-slug="${slug}"`);
  expect(start, `row ${slug} is missing`).toBeGreaterThanOrEqual(0);
  const next = body.indexOf('data-link-row', start + 1);
  return body.slice(start, next === -1 ? body.indexOf('</tbody>', start) : next);
}

/** Legend entries in render order, read from the chart card's legend block. */
function legendSeries(body: string): string[] {
  const start = body.indexOf('data-chart-legend');
  expect(start, 'chart legend is missing').toBeGreaterThanOrEqual(0);
  const block = body.slice(start, body.indexOf('</div>', start));
  return [...block.matchAll(/data-series="([a-z]+)"/g)].map((match) => match[1] ?? '');
}

/** The card heading and the SVG accessible title, both read from inside the chart card. */
function chartTitles(body: string): { heading: string; svgTitle: string } {
  const start = body.indexOf('data-analytics-chart');
  expect(start, 'chart card is missing').toBeGreaterThanOrEqual(0);
  const block = body.slice(start, body.indexOf('data-chart-legend', start));
  return {
    heading: /<h3[^>]*>([^<]*)<\/h3>/.exec(block)?.[1] ?? '',
    svgTitle: /<title id="analytics-chart-title">([^<]*)<\/title>/.exec(block)?.[1] ?? '',
  };
}

/** X-axis ticks in render order, parsed from the chart SVG. */
function axisTicks(body: string): { index: number; x: string; anchor: string }[] {
  return [
    ...body.matchAll(
      /data-axis-tick="(\d+)" x="([\d.]+%)" y="[\d.]+" text-anchor="(start|middle|end)"/g,
    ),
  ].map(([, index, x, anchor]) => ({
    index: Number(index),
    x: x ?? '',
    anchor: anchor ?? '',
  }));
}

beforeEach(async () => {
  dir = mkdtempSync(join(tmpdir(), 'repoint-analytics-'));
  db = openDb(join(dir, 'test.db'));
  migrate(db);
  config = testConfig(join(dir, 'test.db'));
  const checkTarget: CheckFn = async () => ({ status: 'ok', detail: 'reachable' });
  app = await buildApp({ config, db, checkTarget });
});

afterEach(async () => {
  await app.close();
  db.close();
  rmSync(dir, { recursive: true, force: true });
});

describe('GET /links/:slug analytics access', () => {
  it('redirects a signed-out visitor to /login', async () => {
    const response = await detail();
    expect(response.statusCode).toBe(302);
    expect(response.headers.location).toBe('/login');
  });

  it('returns 404 for an unknown slug', async () => {
    const response = await detail(await devCookie(), 'missing-link');
    expect(response.statusCode).toBe(404);
  });

  it('returns 403 for a non-owner', async () => {
    await seedDataset();
    const response = await detail(userCookie('u2', 'bob'));
    expect(response.statusCode).toBe(403);
  });
});

describe('analytics summary and markers', () => {
  it('renders 10 human clicks, 3 bot hits and 2 duplicates', async () => {
    await seedDataset();
    const response = await detail(await devCookie());
    expect(response.statusCode).toBe(200);
    expect(response.body).toContain('data-human-clicks="10"');
    expect(response.body).toContain('data-bot-hits="3"');
    expect(response.body).toContain('data-duplicates="2"');
    expect(response.body).toContain('A click proves an HTTP request reached the redirect');
  });

  it('marks each target version at its creation timestamp', async () => {
    await seedDataset();
    const body = (await detail(await devCookie())).body;
    expect(body).toContain('data-marker="v1"');
    expect(body).toContain('data-marker="v2"');
    expect(body).toContain(`v1 · ${stamp(V1_CREATED)}`);
    expect(body).toContain(`v2 · ${stamp(V2_CREATED)}`);
  });

  it('shows No clicks yet for a link without hits', async () => {
    const cookie = await devCookie();
    await createLink(cookie, 'quiet');
    const body = (await detail(cookie, 'quiet')).body;
    expect(body).toContain('No clicks yet');
    expect(body).not.toContain('data-analytics-chart');
  });

  it('defaults to the last year instead of erroring for a link older than the range cap', async () => {
    const cookie = await devCookie();
    await createLink(cookie, 'veteran');
    const row = db
      .prepare(
        `SELECT l.id AS linkId, t.id AS targetId
         FROM links l JOIN link_targets t ON t.link_id = l.id WHERE l.slug = ?`,
      )
      .get('veteran') as { linkId: number; targetId: number };
    const old = new Date(Date.now() - 400 * 86_400_000).toISOString();
    db.prepare('UPDATE link_targets SET created_at = ? WHERE id = ?').run(old, row.targetId);
    insertHit(row.linkId, row.targetId, old, 'human');
    insertHit(row.linkId, row.targetId, new Date().toISOString(), 'human');

    const response = await detail(cookie, 'veteran');
    expect(response.statusCode).toBe(200);
    expect(response.body).not.toContain('Could not load analytics');
    expect(response.body).toContain('data-analytics-chart');
    // The default window is clamped to the 366-day cap, so only the recent hit counts.
    expect(response.body).toContain('data-human-clicks="1"');
    expect(response.body).toContain('data-analytics-range-capped');
    expect(response.body).toContain('Showing the last year only');

    // The form pre-fills exact UTC instants, so re-applying its own defaults
    // must still fit under the 366-day cap.
    const from = inputValue(response.body, 'analytics-from');
    const to = inputValue(response.body, 'analytics-to');
    expect(from).toBeTruthy();
    expect(to).toBeTruthy();
    const reapplied = await detail(
      cookie,
      'veteran',
      `?from=${encodeURIComponent(from ?? '')}&to=${encodeURIComponent(to ?? '')}&kind=bot`,
    );
    expect(reapplied.statusCode).toBe(200);
    expect(reapplied.body).not.toContain('Could not load analytics');
    expect(reapplied.body).toContain('data-analytics-chart');
  });

  it('keeps the summary and chart when a filter excludes every hit', async () => {
    await seedDataset();
    const cookie = await devCookie();

    const outOfRange = (await detail(cookie, 'acme-demo', '?from=2020-01-01&to=2020-01-02')).body;
    expect(outOfRange).not.toContain('No clicks yet');
    expect(outOfRange).toContain('No clicks in this range');
    expect(outOfRange).toContain('data-analytics-chart');
    expect(outOfRange).toContain('data-human-clicks="0"');

    // A version filter that hides every hit still draws the swaps inside the range.
    const byVersion = (await detail(cookie, 'acme-demo', `?version=1&from=${V2_DAY}&to=${V2_DAY}`)).body;
    expect(byVersion).toContain('data-marker="v2"');
    expect(byVersion).toContain('data-human-clicks="0"');
  });
});

describe('analytics filters', () => {
  it('lists exactly the drawn series in the legend for every kind', async () => {
    await seedDataset();
    const cookie = await devCookie();
    const expected: Record<AnalyticsKind, string[]> = {
      human: ['human'],
      bot: ['bot'],
      all: ['human', 'bot', 'duplicate'],
    };
    for (const kind of ANALYTICS_KINDS) {
      const body = (await detail(cookie, 'acme-demo', `?kind=${kind}`)).body;
      expect(body, kind).not.toContain('No series visible');
      expect(legendSeries(body), kind).toEqual(expected[kind]);
    }
  });

  it.each(ANALYTICS_KINDS)(
    'keeps the card heading and the SVG title in agreement for kind=%s',
    async (kind) => {
      await seedDataset();
      const expected: Record<AnalyticsKind, string> = {
        human: 'Human clicks over time',
        bot: 'Bot hits over time',
        all: 'All hits over time',
      };
      const titles = chartTitles(
        (await detail(await devCookie(), 'acme-demo', `?kind=${kind}`)).body,
      );
      expect(titles.heading, kind).not.toBe('');
      expect(titles.svgTitle, kind).not.toBe('');
      expect(titles.heading, kind).toBe(titles.svgTitle);
      expect(titles.heading, kind).toBe(expected[kind]);
    },
  );

  it('draws only the human step series by default', async () => {
    await seedDataset();
    const body = (await detail(await devCookie())).body;
    expect(body).toContain('data-chart-kind="human"');
    expect(body).toContain('data-series="human"');
    expect(body).not.toContain('data-series="bot"');
    expect(body).not.toContain('data-series="duplicate"');
    expect(body).not.toContain('stroke-chart-bot');
  });

  it('stacks bot hits and duplicates separately with kind=all', async () => {
    await seedDataset();
    const body = (await detail(await devCookie(), 'acme-demo', '?kind=all')).body;
    expect(body).toContain('data-chart-kind="all"');
    for (const key of ['human', 'bot', 'duplicate']) {
      expect(body).toContain(`data-series="${key}"`);
      expect(body).toContain(`data-band="${key}"`);
    }
  });

  it('draws only bot hits with kind=bot but keeps the full summary', async () => {
    await seedDataset();
    const body = (await detail(await devCookie(), 'acme-demo', '?kind=bot')).body;
    expect(body).toContain('data-chart-kind="bot"');
    expect(body).toContain('data-series="bot"');
    expect(body).not.toContain('data-series="human"');
    expect(body).toContain('data-human-clicks="10"');
  });

  it('accepts the type alias and the stacked flag', async () => {
    await seedDataset();
    const cookie = await devCookie();
    expect((await detail(cookie, 'acme-demo', '?type=bot')).body).toContain('data-chart-kind="bot"');
    expect((await detail(cookie, 'acme-demo', '?stacked=1')).body).toContain('data-chart-kind="all"');
  });

  it('pre-fills exact instants, so re-applying either form keeps a mid-hour range', async () => {
    await seedDataset();
    const cookie = await devCookie();
    // After the 15:05 humans, before the 17:05 duplicates: 2 bots at 16:05 only.
    const from = seedInstant(1, 16, 0);
    const to = seedInstant(1, 17, 30);

    const first = (await detail(cookie, 'acme-demo', `?from=${from}&to=${to}`)).body;
    expect(first).toContain('data-human-clicks="0"');
    expect(first).toContain('data-raw-hits-total="4"');

    const forms: [string, string][] = [
      ['analytics-from', 'analytics-to'],
      ['raw-hits-from', 'raw-hits-to'],
    ];
    for (const [fromId, toId] of forms) {
      const reappliedFrom = inputValue(first, fromId);
      const reappliedTo = inputValue(first, toId);
      expect(reappliedFrom).toBeTruthy();
      expect(reappliedTo).toBeTruthy();
      const body = (
        await detail(
          cookie,
          'acme-demo',
          `?from=${encodeURIComponent(reappliedFrom ?? '')}&to=${encodeURIComponent(reappliedTo ?? '')}`,
        )
      ).body;
      expect(body).toContain('data-human-clicks="0"');
      expect(body).toContain('data-raw-hits-total="4"');
      expect(inputValue(body, fromId)).toBe(reappliedFrom);
      expect(inputValue(body, toId)).toBe(reappliedTo);
    }
  });

  it('narrows the summary to one UTC day', async () => {
    await seedDataset();
    const body = (await detail(await devCookie(), 'acme-demo', `?from=${V2_DAY}&to=${V2_DAY}`)).body;
    expect(body).toContain('data-human-clicks="6"');
    expect(body).toContain('data-bot-hits="2"');
    expect(body).toContain('data-duplicates="2"');
    expect(body).not.toContain('data-marker-legend="v1"');
    expect(body).toContain('data-marker-legend="v2"');
  });

  it('renders two edge-pinned hourly axis labels for a 12-hour range', async () => {
    await seedDataset();
    const body = (
      await detail(
        await devCookie(),
        'acme-demo',
        `?from=${V2_DAY}T12:00:00Z&to=${V2_DAY}T23:59:59Z`,
      )
    ).body;
    expect(axisTicks(body)).toEqual([
      { index: 0, x: '0.00%', anchor: 'start' },
      { index: 11, x: '100.00%', anchor: 'end' },
    ]);
  });

  it('narrows the summary to one target version', async () => {
    await seedDataset();
    const body = (await detail(await devCookie(), 'acme-demo', '?version=1')).body;
    expect(body).toContain('data-human-clicks="4"');
    expect(body).toContain('data-bot-hits="1"');
    expect(body).toContain('data-duplicates="0"');
  });

  it('renders an inline error for an unknown version without breaking the page', async () => {
    await seedDataset();
    const response = await detail(await devCookie(), 'acme-demo', '?version=9');
    expect(response.statusCode).toBe(200);
    expect(response.body).toContain('Could not load analytics');
    expect(response.body).toContain('id="repoint-form"');
    expect(response.body).toContain('id="target-history"');
    expect(response.body).not.toContain('data-analytics-chart');
  });

  it('sizes the y-axis gutter for a five-digit maximum', async () => {
    const cookie = await devCookie();
    await createLink(cookie, 'tall-axis');
    const row = db
      .prepare(
        `SELECT l.id AS linkId, t.id AS targetId
         FROM links l JOIN link_targets t ON t.link_id = l.id WHERE l.slug = ?`,
      )
      .get('tall-axis') as { linkId: number; targetId: number };
    const ts = new Date().toISOString();
    const insert = db.prepare(
      'INSERT INTO hits (link_id, target_id, ts, bot_name, is_duplicate) VALUES (?, ?, ?, NULL, 0)',
    );
    const seedHits = db.transaction((count: number) => {
      for (let i = 0; i < count; i += 1) insert.run(row.linkId, row.targetId, ts);
    });
    seedHits(12_000);

    const body = (await detail(cookie, 'tall-axis')).body;
    expect(body).toContain('data-y-axis-chars="5"');
    expect(body).toContain('w-max');
    expect(body).toContain('>20000</span>');
    expect(body).toContain('>10000</span>');
  });
});

describe('analytics reconciliation', () => {
  it('matches the dashboard list total and the raw hit table', async () => {
    const { linkId } = await seedDataset();
    const cookie = await devCookie();

    const expected = (
      db
        .prepare(
          'SELECT COUNT(*) AS count FROM hits WHERE link_id = ? AND bot_name IS NULL AND is_duplicate = 0',
        )
        .get(linkId) as { count: number }
    ).count;
    expect(expected).toBe(10);

    const dashboard = await app.inject({ method: 'GET', url: '/dashboard', headers: { cookie } });
    expect(rowFor(dashboard.body, 'acme-demo')).toContain(`data-human-clicks="${expected}"`);

    const analytics = (await detail(cookie)).body;
    expect(analytics).toContain(`data-human-clicks="${expected}"`);
  });

  it('reconciles the capped default summary separately from the all-time dashboard total', async () => {
    const cookie = await devCookie();
    await createLink(cookie, 'long-retention');
    const row = db
      .prepare(
        `SELECT l.id AS linkId, t.id AS targetId
         FROM links l JOIN link_targets t ON t.link_id = l.id WHERE l.slug = ?`,
      )
      .get('long-retention') as { linkId: number; targetId: number };
    const old = seedInstant(400, 12);
    const oldDay = old.slice(0, 10);
    db.prepare('UPDATE link_targets SET created_at = ? WHERE id = ?').run(old, row.targetId);
    insertHit(row.linkId, row.targetId, old, 'human');
    insertHit(row.linkId, row.targetId, new Date().toISOString(), 'human');

    // The dashboard row is all-time; the default summary is the capped window.
    const dashboard = await app.inject({ method: 'GET', url: '/dashboard', headers: { cookie } });
    expect(rowFor(dashboard.body, 'long-retention')).toContain('data-human-clicks="2"');
    const defaultView = (await detail(cookie, 'long-retention')).body;
    expect(defaultView).toContain('data-human-clicks="1"');
    expect(defaultView).toContain('data-analytics-range-capped');
    expect(defaultView).toContain('Showing the last year only');

    // An explicit range around the old day agrees with the range-scoped SQL.
    const scoped = (await detail(cookie, 'long-retention', `?from=${oldDay}&to=${oldDay}`)).body;
    expect(scoped).toContain('data-human-clicks="1"');
    expect(scoped).not.toContain('data-analytics-range-capped');
    const sql = (
      db
        .prepare(
          `SELECT COUNT(*) AS count FROM hits
           WHERE link_id = ? AND bot_name IS NULL AND is_duplicate = 0
             AND ts >= ? AND ts <= ?`,
        )
        .get(row.linkId, `${oldDay}T00:00:00.000Z`, `${oldDay}T23:59:59.999Z`) as { count: number }
    ).count;
    expect(sql).toBe(1);
  });
});

describe('analytics failure isolation', () => {
  it('renders the error state instead of a 500 when the hit log is unreadable', async () => {
    // Safe to break hits here: beforeEach gives every test its own migrated database.
    await seedDataset();
    const cookie = await devCookie();
    db.exec('DROP TABLE hits');

    const response = await detail(cookie);
    expect(response.statusCode).toBe(200);
    expect(response.body).toContain('Could not load analytics');
    expect(response.body).toContain('id="repoint-form"');
    expect(response.body).toContain('id="target-history"');
  });

  it('logs the analytics failure instead of swallowing it', async () => {
    const { linkId } = await seedDataset();
    db.exec('DROP TABLE hits');
    const calls: { context: { err: unknown }; message: string }[] = [];

    const view = loadAnalyticsSection({
      db,
      linkId,
      slug: 'acme-demo',
      query: {},
      logger: { error: (context, message) => calls.push({ context, message }) },
    });

    expect(view.state).toBe('error');
    expect(calls).toHaveLength(1);
    expect(calls[0]?.message).toBe('failed to load analytics');
    expect(calls[0]?.context.err).toBeInstanceOf(Error);
  });
});
