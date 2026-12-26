import { randomBytes } from 'node:crypto';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import type { FastifyInstance } from 'fastify';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { buildApp } from '../../src/app.js';
import { loadConfig, type Config } from '../../src/config.js';
import { openDb, type Db } from '../../src/db/client.js';
import { migrate } from '../../src/db/migrate.js';
import type { CheckFn } from '../../src/health/types.js';
import { createDedupe } from '../../src/hits/dedupe.js';
import { createHitLogger } from '../../src/hits/logger.js';
import { createHitWriter } from '../../src/hits/writer.js';
import { visitorHash } from '../../src/hits/visitor-hash.js';
import { fetchCsrfToken } from '../helpers/csrf.js';

const DESKTOP_UA =
  'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Safari/537.36';
const IPHONE_UA =
  'Mozilla/5.0 (iPhone; CPU iPhone OS 17_5 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.5 Mobile/15E148 Safari/604.1';
const SLACKBOT_UA = 'Slackbot-LinkExpanding 1.0 (+https://api.slack.com/robots)';
const WHATSAPP_UA = 'WhatsApp/2.23.20.0 A';
const CURL_UA = 'curl/7.88.1';

let dir: string;
let db: Db;
let app: FastifyInstance;
let config: Config;

interface HitRow {
  id: number;
  link_id: number;
  target_id: number;
  ts: string;
  method: string;
  path: string;
  status: number;
  user_agent: string | null;
  referer: string | null;
  device_class: string | null;
  bot_name: string | null;
  visitor_hash: string | null;
  is_duplicate: number;
}

function testConfig(databasePath: string, overrides: Record<string, string> = {}): Config {
  return loadConfig({
    NODE_ENV: 'test',
    DATABASE_PATH: databasePath,
    BASE_URL: 'http://localhost:3000',
    SESSION_SECRET: randomBytes(32).toString('hex'),
    IP_HASH_SECRET: randomBytes(32).toString('hex'),
    DEV_AUTH: '1',
    TRUST_PROXY: '1',
    FREE_LINK_LIMIT: '10',
    FREE_REPOINT_LIMIT: '3',
    ...overrides,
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

async function mutate(
  method: 'POST' | 'PATCH' | 'DELETE',
  url: string,
  cookie: string,
  payload?: Record<string, unknown>,
) {
  return app.inject({
    method,
    url,
    headers: {
      cookie,
      ...(payload ? { 'content-type': 'application/json' } : {}),
      'x-csrf-token': await fetchCsrfToken(app, cookie),
    },
    ...(payload ? { payload } : {}),
  });
}

async function createLink(cookie: string, slug: string, targetUrl = `https://example.com/${slug}`): Promise<void> {
  const response = await mutate('POST', '/api/links', cookie, { slug, targetUrl });
  expect(response.statusCode, response.body).toBe(201);
}

function hitRows(): HitRow[] {
  return db.prepare('SELECT * FROM hits ORDER BY id').all() as HitRow[];
}

function linkAndTarget(slug: string, version = 1): { linkId: number; targetId: number } {
  return db
    .prepare(
      `SELECT l.id AS linkId, t.id AS targetId
       FROM links l JOIN link_targets t ON t.link_id = l.id
       WHERE l.slug = ? AND t.version = ?`,
    )
    .get(slug, version) as { linkId: number; targetId: number };
}

function pastIso(ms = 60_000): string {
  return new Date(Date.now() - ms).toISOString();
}

beforeEach(async () => {
  dir = mkdtempSync(join(tmpdir(), 'repoint-hits-'));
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

describe('raw hit logging on the redirect path', () => {
  it('records one hit for a 302 with the live target version and visitor facts', async () => {
    const cookie = await devCookie();
    await createLink(cookie, 'walk', 'https://example.com/a');
    const { linkId, targetId } = linkAndTarget('walk');

    const response = await app.inject({
      method: 'GET',
      url: '/walk',
      headers: { 'user-agent': DESKTOP_UA, referer: 'https://ref.example/from' },
    });
    expect(response.statusCode).toBe(302);
    expect(response.headers.location).toBe('https://example.com/a');

    const rows = hitRows();
    expect(rows).toHaveLength(1);
    const hit = rows[0]!;
    expect(hit).toMatchObject({
      link_id: linkId,
      target_id: targetId,
      method: 'GET',
      path: '/walk',
      status: 302,
      user_agent: DESKTOP_UA,
      referer: 'https://ref.example/from',
      device_class: 'desktop',
      bot_name: null,
      is_duplicate: 0,
    });
    expect(hit.visitor_hash).toMatch(/^[0-9a-f]{16}$/);
    expect(hit.ts).toMatch(/Z$/);
    expect(Math.abs(Date.parse(hit.ts) - Date.now())).toBeLessThan(10_000);
  });

  it('records HEAD as HEAD with the same 302', async () => {
    const cookie = await devCookie();
    await createLink(cookie, 'walk');

    const response = await app.inject({ method: 'HEAD', url: '/walk' });
    expect(response.statusCode).toBe(302);

    const rows = hitRows();
    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({ method: 'HEAD', status: 302, path: '/walk' });
  });

  it('classifies an iPhone user-agent as mobile', async () => {
    const cookie = await devCookie();
    await createLink(cookie, 'walk');

    await app.inject({ method: 'GET', url: '/walk', headers: { 'user-agent': IPHONE_UA } });

    expect(hitRows()[0]).toMatchObject({ device_class: 'mobile', bot_name: null });
  });

  it('stores a non-browser client as a device bot without inventing a named rule', async () => {
    const cookie = await devCookie();
    await createLink(cookie, 'walk');

    await app.inject({ method: 'GET', url: '/walk', headers: { 'user-agent': CURL_UA } });

    expect(hitRows()[0]).toMatchObject({
      user_agent: CURL_UA,
      device_class: 'bot',
      bot_name: null,
    });
  });

  it('labels bot hits and marks a same-visitor repeat as duplicate', async () => {
    const cookie = await devCookie();
    await createLink(cookie, 'walk', 'https://example.com/a');

    const slack = await app.inject({
      method: 'GET',
      url: '/walk',
      headers: { 'user-agent': SLACKBOT_UA },
    });
    const whatsapp = await app.inject({
      method: 'GET',
      url: '/walk',
      headers: { 'user-agent': WHATSAPP_UA },
    });
    expect(slack.statusCode).toBe(302);
    expect(whatsapp.statusCode).toBe(302);

    const rows = hitRows();
    expect(rows).toHaveLength(2);
    expect(rows[0]).toMatchObject({
      user_agent: SLACKBOT_UA,
      bot_name: 'Slackbot-LinkExpanding',
      device_class: 'bot',
      is_duplicate: 0,
    });
    expect(rows[1]!.visitor_hash).toBe(rows[0]!.visitor_hash);
    expect(rows[1]).toMatchObject({
      user_agent: WHATSAPP_UA,
      bot_name: 'WhatsApp',
      device_class: 'bot',
      is_duplicate: 1,
    });
  });

  it('never stores the client address, even from a trusted proxy header', async () => {
    const cookie = await devCookie();
    await createLink(cookie, 'walk');

    const response = await app.inject({
      method: 'GET',
      url: '/walk',
      headers: { 'x-forwarded-for': '203.0.113.7', 'user-agent': DESKTOP_UA },
    });
    expect(response.statusCode).toBe(302);

    const rows = hitRows();
    expect(rows).toHaveLength(1);
    const hit = rows[0]!;
    // The hash proves the forwarded address was the client identity ...
    expect(hit.visitor_hash).toBe(
      visitorHash(config.ipHashSecret, '203.0.113.7', 'desktop', Date.parse(hit.ts)),
    );
    expect(hit.visitor_hash).not.toBe(
      visitorHash(config.ipHashSecret, '127.0.0.1', 'desktop', Date.parse(hit.ts)),
    );
    // ... while the raw address itself never reaches the database.
    expect(JSON.stringify(db.prepare('SELECT * FROM hits').all())).not.toContain('203.0.113.7');
  });

  it('rotates the visitor hash across UTC dates for the same address and UA', async () => {
    const cookie = await devCookie();
    await createLink(cookie, 'walk');
    const { linkId, targetId } = linkAndTarget('walk');
    const writer = createHitWriter(db);
    const dedupe = createDedupe(db);
    const request = {
      method: 'GET',
      url: '/walk',
      ip: '203.0.113.7',
      headers: { 'user-agent': DESKTOP_UA },
    };
    const link = { id: linkId, slug: 'walk' };
    const target = { id: targetId, version: 1 };

    createHitLogger({ writer, dedupe, ipHashSecret: config.ipHashSecret, now: () => Date.UTC(2025, 0, 1, 12) })(
      request,
      link,
      target,
      302,
    );
    createHitLogger({ writer, dedupe, ipHashSecret: config.ipHashSecret, now: () => Date.UTC(2025, 0, 2, 12) })(
      request,
      link,
      target,
      302,
    );

    const rows = hitRows();
    expect(rows).toHaveLength(2);
    expect(rows[0]!.ts.startsWith('2025-01-01')).toBe(true);
    expect(rows[1]!.ts.startsWith('2025-01-02')).toBe(true);
    expect(rows[0]!.visitor_hash).not.toBe(rows[1]!.visitor_hash);
  });

  it('records a 410 for an expired and for a soft-deleted link against their active target', async () => {
    const cookie = await devCookie();
    await createLink(cookie, 'expired-one');
    await createLink(cookie, 'deleted-one');
    db.prepare('UPDATE links SET expires_at = ? WHERE slug = ?').run(pastIso(), 'expired-one');
    expect((await mutate('DELETE', '/api/links/deleted-one', cookie)).statusCode).toBe(204);

    expect((await app.inject({ method: 'GET', url: '/expired-one' })).statusCode).toBe(410);
    expect((await app.inject({ method: 'GET', url: '/deleted-one' })).statusCode).toBe(410);

    const rows = hitRows();
    expect(rows).toHaveLength(2);
    expect(rows[0]).toMatchObject({
      target_id: linkAndTarget('expired-one').targetId,
      status: 410,
      path: '/expired-one',
    });
    expect(rows[1]).toMatchObject({
      target_id: linkAndTarget('deleted-one').targetId,
      status: 410,
      path: '/deleted-one',
    });
  });

  it('does not log an unknown slug', async () => {
    const response = await app.inject({ method: 'GET', url: '/missing' });
    expect(response.statusCode).toBe(404);
    expect(hitRows()).toHaveLength(0);
  });

  it('keeps the target version each hit saw across a repoint', async () => {
    const cookie = await devCookie();
    await createLink(cookie, 'walk', 'https://example.com/a');
    const versionOne = linkAndTarget('walk', 1).targetId;

    expect((await app.inject({ method: 'GET', url: '/walk' })).statusCode).toBe(302);

    const repointed = await mutate('PATCH', '/api/links/walk/target', cookie, {
      targetUrl: 'https://example.com/b',
    });
    expect(repointed.statusCode, repointed.body).toBe(200);
    const versionTwo = linkAndTarget('walk', 2).targetId;

    const second = await app.inject({ method: 'GET', url: '/walk' });
    expect(second.statusCode).toBe(302);
    expect(second.headers.location).toBe('https://example.com/b');

    const rows = hitRows();
    expect(rows).toHaveLength(2);
    expect(rows[0]!.target_id).toBe(versionOne);
    expect(rows[1]!.target_id).toBe(versionTwo);
  });

  it('keeps the 302 but writes no hit when LOADTEST_SKIP_HITS is set', async () => {
    const cookie = await devCookie();
    await createLink(cookie, 'walk', 'https://example.com/a');
    const skipApp = await buildApp({
      config: testConfig(join(dir, 'test.db'), { LOADTEST_SKIP_HITS: '1' }),
      db,
    });

    try {
      const response = await skipApp.inject({
        method: 'GET',
        url: '/walk',
        headers: { 'user-agent': DESKTOP_UA },
      });
      expect(response.statusCode).toBe(302);
      expect(response.headers.location).toBe('https://example.com/a');
    } finally {
      await skipApp.close();
    }

    expect(hitRows()).toHaveLength(0);
  });

  it('keeps the 302 and Location when the hit writer throws', async () => {
    const cookie = await devCookie();
    await createLink(cookie, 'walk', 'https://example.com/a');
    const isolated = await buildApp({
      config,
      db,
      hitWriter: () => {
        throw new Error('hit write failed');
      },
    });

    try {
      const response = await isolated.inject({ method: 'GET', url: '/walk' });
      expect(response.statusCode).toBe(302);
      expect(response.headers.location).toBe('https://example.com/a');
    } finally {
      await isolated.close();
    }

    expect(hitRows()).toHaveLength(0);
  });
});
