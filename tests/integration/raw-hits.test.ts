import { randomBytes } from 'node:crypto';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import type { FastifyInstance } from 'fastify';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { buildApp } from '../../src/app.js';
import { createSession } from '../../src/auth/session.js';
import { loadConfig, type Config } from '../../src/config.js';
import { openDb, type Db } from '../../src/db/client.js';
import { migrate } from '../../src/db/migrate.js';
import type { CheckFn } from '../../src/health/types.js';
import {
  countRawHits,
  hitExtent,
  loadRawHits,
  type RawHitQuery,
} from '../../src/hits/raw.js';
import { csrfHeaders } from '../helpers/csrf.js';
import { seedInstant } from '../helpers/seed-time.js';

let dir: string;
let db: Db;
let app: FastifyInstance;
let config: Config;

const CSV_HEADER = 'ts,method,path,status,ua,referer,device,bot,target_version,visitor_hash,duplicate';
const JSON_KEYS = [
  'ts',
  'method',
  'path',
  'status',
  'ua',
  'referer',
  'device',
  'bot',
  'target_version',
  'visitor_hash',
  'duplicate',
];

const V1_CREATED = seedInstant(2, 10);
const V2_CREATED = seedInstant(1, 15);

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

interface SeededLink {
  linkId: number;
  v1: number;
  v2: number;
}

function linkTargets(slug: string): SeededLink {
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

type HitKind = 'human' | 'bot' | 'duplicate';

interface HitSeed {
  ts: string;
  kind?: HitKind;
  botName?: string | null;
  userAgent?: string | null;
  referer?: string | null;
  deviceClass?: string | null;
  visitorHash?: string | null;
  method?: string;
  path?: string;
  status?: number | null;
}

function insertHit(linkId: number, targetId: number, seed: HitSeed): void {
  const kind = seed.kind ?? 'human';
  const botName =
    seed.botName === undefined ? (kind === 'bot' ? 'Slackbot-LinkExpanding' : null) : seed.botName;
  db.prepare(
    `INSERT INTO hits
       (link_id, target_id, ts, method, path, status, user_agent, referer,
        device_class, bot_name, visitor_hash, is_duplicate)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
  ).run(
    linkId,
    targetId,
    seed.ts,
    seed.method ?? 'GET',
    seed.path ?? '/acme-demo',
    seed.status === undefined ? 302 : seed.status,
    seed.userAgent === undefined
      ? kind === 'bot'
        ? 'Slackbot-LinkExpanding 1.0'
        : 'Mozilla/5.0'
      : seed.userAgent,
    seed.referer ?? null,
    seed.deviceClass === undefined ? (kind === 'bot' ? 'bot' : 'desktop') : seed.deviceClass,
    botName,
    seed.visitorHash === undefined ? 'aaaaaaaaaaaaaaaa' : seed.visitorHash,
    kind === 'duplicate' ? 1 : 0,
  );
}

/** 10 human, 3 bot and 2 duplicates across two versions, like the analytics fixture. */
async function seedDataset(slug = 'acme-demo'): Promise<SeededLink> {
  const cookie = await devCookie();
  await createLink(cookie, slug);
  await repoint(cookie, slug, 'https://example.com/b');
  const ids = linkTargets(slug);
  db.prepare('UPDATE link_targets SET created_at = ? WHERE id = ?').run(V1_CREATED, ids.v1);
  db.prepare('UPDATE link_targets SET created_at = ? WHERE id = ?').run(V2_CREATED, ids.v2);

  for (let i = 0; i < 4; i += 1) {
    insertHit(ids.linkId, ids.v1, { ts: seedInstant(2, 10, 5), visitorHash: '1111111111111111' });
  }
  insertHit(ids.linkId, ids.v1, { ts: seedInstant(2, 11, 5), kind: 'bot', visitorHash: '1111111111111112' });
  for (let i = 0; i < 6; i += 1) {
    insertHit(ids.linkId, ids.v2, { ts: seedInstant(1, 15, 5), visitorHash: '2222222222222222' });
  }
  for (let i = 0; i < 2; i += 1) {
    insertHit(ids.linkId, ids.v2, { ts: seedInstant(1, 16, 5), kind: 'bot', visitorHash: '2222222222222223' });
  }
  for (let i = 0; i < 2; i += 1) {
    insertHit(ids.linkId, ids.v2, { ts: seedInstant(1, 17, 5), kind: 'duplicate', visitorHash: '2222222222222224' });
  }
  return ids;
}

/** One bot hit on v1 and one duplicate on v2: the two-row export fixture. */
async function seedExportLink(slug = 'export-demo'): Promise<SeededLink> {
  const cookie = await devCookie();
  await createLink(cookie, slug);
  await repoint(cookie, slug, 'https://example.com/b');
  const ids = linkTargets(slug);
  insertHit(ids.linkId, ids.v1, {
    ts: seedInstant(1, 9, 10),
    kind: 'bot',
    userAgent: 'Slackbot, "preview"',
    botName: 'Slackbot-LinkExpanding',
    visitorHash: '1111111111111111',
  });
  insertHit(ids.linkId, ids.v2, {
    ts: seedInstant(1, 9, 40),
    kind: 'duplicate',
    visitorHash: '2222222222222222',
  });
  return ids;
}

function detail(cookie?: string, slug = 'acme-demo', query = '') {
  return app.inject({
    method: 'GET',
    url: `/links/${slug}${query}`,
    headers: cookie ? { cookie } : {},
  });
}

function exportRequest(path: string, cookie?: string) {
  return app.inject({ method: 'GET', url: path, headers: cookie ? { cookie } : {} });
}

function hitsApi(cookie: string, slug = 'acme-demo', query = '') {
  return app.inject({ method: 'GET', url: `/api/links/${slug}/hits${query}`, headers: { cookie } });
}

interface HitRow {
  ts: string;
  bot: string | null;
  duplicate: boolean;
  version: number;
  visitorHash: string | null;
}

beforeEach(async () => {
  dir = mkdtempSync(join(tmpdir(), 'repoint-raw-hits-'));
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

describe('GET /api/links/:slug/hits', () => {
  it('returns every hit with bot and duplicate flags and the full hash', async () => {
    await seedDataset();
    const response = await hitsApi(await devCookie());
    expect(response.statusCode).toBe(200);

    const body = response.json();
    expect(body.total).toBe(15);
    expect(body.shown).toBe(15);
    expect(body.truncated).toBe(false);
    const rows = body.rows as HitRow[];
    expect(rows.some((row) => row.bot === 'Slackbot-LinkExpanding')).toBe(true);
    expect(rows.some((row) => row.duplicate)).toBe(true);
    // The API keeps the full hash; truncation is the table's presentation.
    expect(rows.map((row) => row.visitorHash)).toContain('1111111111111111');
  });

  it('shows only the selected target version', async () => {
    await seedDataset();
    const body = (await hitsApi(await devCookie(), 'acme-demo', '?version=1')).json();

    const rows = body.rows as HitRow[];
    expect(rows).toHaveLength(5);
    expect(new Set(rows.map((row) => row.version))).toEqual(new Set([1]));
    expect(body.total).toBe(5);
    expect(rows.map((row) => row.visitorHash)).not.toContain('2222222222222222');
  });

  it('narrows the table to bot rows with kind=bot', async () => {
    await seedDataset();
    const body = (await hitsApi(await devCookie(), 'acme-demo', '?kind=bot')).json();

    const rows = body.rows as HitRow[];
    expect(rows).toHaveLength(3);
    expect(rows.every((row) => row.bot !== null)).toBe(true);
  });

  it('reports an empty log for a link without hits', async () => {
    const cookie = await devCookie();
    await createLink(cookie, 'quiet');
    const body = (await hitsApi(cookie, 'quiet')).json();

    expect(body.total).toBe(0);
    expect(body.hasHits).toBe(false);
    expect(body.filteredEmpty).toBe(false);
    // Exports stay available: an empty log is still a valid (header-only) export.
    expect(body.exports.csv).toContain('/hits.csv');
  });

  it('rejects an unknown version with the shared filter error', async () => {
    await seedDataset();
    const response = await hitsApi(await devCookie(), 'acme-demo', '?version=9');
    expect(response.statusCode).toBe(400);
    expect(response.json()).toMatchObject({ error: 'invalid_filters', field: 'version' });
  });

  it('answers 500 while the rest of the link still reads when the hit log is unreadable', async () => {
    // Safe to break hits here: beforeEach gives every test its own migrated database.
    await seedDataset();
    const cookie = await devCookie();
    db.exec('DROP TABLE hits');

    expect((await hitsApi(cookie)).statusCode).toBe(500);
    // The detail document and its summary do not depend on the hit log.
    expect((await detail(cookie)).statusCode).toBe(200);
  });
});

describe('countRawHits', () => {
  it('counts the same filtered rows the table loads, not the whole log', async () => {
    const ids = await seedDataset();
    const extent = hitExtent(db, ids.linkId);
    const query = (overrides: Partial<RawHitQuery> = {}): RawHitQuery => ({
      linkId: ids.linkId,
      from: extent.from,
      to: extent.to,
      version: null,
      kind: 'all',
      ...overrides,
    });

    // The whole log: 10 human, 3 bot and 2 duplicate rows.
    expect(countRawHits(db, query())).toBe(15);
    expect(countRawHits(db, query())).toBe(loadRawHits(db, query()).length);

    // kind and version narrow the count exactly like the table's rows.
    const narrowed = [
      query({ kind: 'human' }),
      query({ kind: 'bot' }),
      query({ version: 1 }),
      query({ version: 2 }),
      query({ kind: 'human', version: 2 }),
    ];
    for (const filtered of narrowed) {
      expect(countRawHits(db, filtered)).toBe(loadRawHits(db, filtered).length);
      expect(countRawHits(db, filtered)).toBeLessThan(15);
    }
  });
});

describe('device-classified bots without a named rule', () => {
  it('is a bot in every filter, label and export, never a human click', async () => {
    const ids = await seedDataset();
    insertHit(ids.linkId, ids.v2, {
      ts: seedInstant(1, 18, 5),
      kind: 'bot',
      botName: null,
      deviceClass: 'bot',
      userAgent: 'curl/7.88.1',
    });
    const cookie = await devCookie();

    const all = (await hitsApi(cookie)).json();
    expect(all.total).toBe(16);
    expect((await hitsApi(cookie, 'acme-demo', '?kind=human')).json().total).toBe(10);

    const bot = (await hitsApi(cookie, 'acme-demo', '?kind=bot')).json();
    expect(bot.total).toBe(4);
    const botRows = bot.rows as HitRow[];
    expect(botRows.every((row) => row.bot !== null)).toBe(true);
    expect(botRows.filter((row) => row.bot === 'unlabeled')).toHaveLength(1);

    const exported = (await exportRequest('/api/links/acme-demo/hits.json', cookie)).json() as Record<
      string,
      unknown
    >[];
    expect(exported).toContainEqual(
      expect.objectContaining({ device: 'bot', ua: 'curl/7.88.1', bot: 'unlabeled' }),
    );

    const csv = await exportRequest('/api/links/acme-demo/hits.csv', cookie);
    expect(csv.body.split('\n').some((line) => line.includes(',bot,unlabeled,'))).toBe(true);
  });
});

describe('hit exports', () => {
  it('downloads CSV with the exact header and both raw rows', async () => {
    await seedExportLink();
    const response = await exportRequest('/api/links/export-demo/hits.csv', await devCookie());

    expect(response.statusCode).toBe(200);
    expect(response.headers['content-type']).toContain('text/csv');
    expect(response.headers['content-disposition']).toBe(
      'attachment; filename="repoint-export-demo-hits.csv"',
    );
    const lines = response.body.trimEnd().split('\n');
    expect(lines[0]).toBe(CSV_HEADER);
    expect(lines).toHaveLength(3);
    // The bot UA holds a comma and a quote, so it must be quoted with doubled quotes.
    expect(response.body).toContain('"Slackbot, ""preview"""');
    expect(lines.some((line) => line.endsWith(',true'))).toBe(true);
  });

  it('downloads JSON with the 11 PRD keys and their types', async () => {
    await seedExportLink();
    const response = await exportRequest('/api/links/export-demo/hits.json', await devCookie());

    expect(response.statusCode).toBe(200);
    expect(response.headers['content-type']).toContain('application/json');
    const hits = response.json() as Record<string, unknown>[];
    expect(hits).toHaveLength(2);
    for (const hit of hits) expect(Object.keys(hit)).toEqual(JSON_KEYS);
    const bot = hits.find((hit) => hit.bot !== null);
    expect(typeof bot?.bot).toBe('string');
    expect(bot?.duplicate).toBe(false);
    const duplicate = hits.find((hit) => hit.duplicate === true);
    expect(duplicate?.duplicate).toBe(true);
    expect(typeof duplicate?.target_version).toBe('number');
  });

  it('applies the version filter to both formats', async () => {
    await seedExportLink();
    const cookie = await devCookie();

    const csv = await exportRequest('/api/links/export-demo/hits.csv?version=1', cookie);
    expect(csv.body.trimEnd().split('\n')).toHaveLength(2);
    expect(csv.body).toContain('Slackbot');

    const json = (await exportRequest('/api/links/export-demo/hits.json?version=2', cookie)).json() as {
      target_version: number;
    }[];
    expect(json).toHaveLength(1);
    expect(json[0]?.target_version).toBe(2);
  });

  it('exports the whole log by default, past the chart range cap', async () => {
    const ids = await seedExportLink('export-old');
    const oldTs = seedInstant(400, 9, 0);
    insertHit(ids.linkId, ids.v1, { ts: oldTs, visitorHash: '3333333333333333' });
    const cookie = await devCookie();

    const response = await exportRequest('/api/links/export-old/hits.json', cookie);

    expect(response.statusCode).toBe(200);
    const hits = response.json() as { ts: string }[];
    expect(hits).toHaveLength(3);
    expect(hits.map((hit) => hit.ts)).toContain(oldTs);

    // The page's export link must not bake in the chart's default window.
    const href = ((await hitsApi(cookie, 'export-old')).json() as { exports: { csv: string } }).exports
      .csv;
    expect(href).toBeTruthy();
    expect(href).not.toContain('from=');
    const csv = await exportRequest(href ?? '', cookie);
    expect(csv.body.trimEnd().split('\n')).toHaveLength(4);
  });

  it('answers 401 without a session for both formats', async () => {
    await seedExportLink();
    for (const format of ['csv', 'json']) {
      const response = await exportRequest(`/api/links/export-demo/hits.${format}`);
      expect(response.statusCode, format).toBe(401);
    }
  });

  it('answers 403 for a non-owner and 404 for an unknown slug', async () => {
    await seedExportLink();
    const stranger = await exportRequest('/api/links/export-demo/hits.csv', userCookie('u2', 'bob'));
    expect(stranger.statusCode).toBe(403);

    const missing = await exportRequest('/api/links/missing-link/hits.json', await devCookie());
    expect(missing.statusCode).toBe(404);
  });

  it('answers 400 with the rejected field for an unknown version', async () => {
    await seedExportLink();
    const response = await exportRequest('/api/links/export-demo/hits.csv?version=9', await devCookie());

    expect(response.statusCode).toBe(400);
    expect(response.json()).toMatchObject({ error: 'invalid_filters', field: 'version' });
  });
});
