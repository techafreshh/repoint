import { randomBytes } from 'node:crypto';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import type { FastifyInstance } from 'fastify';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { buildApp } from '../../src/app.js';
import { createSession } from '../../src/auth/session.js';
import { loadConfig, type Config } from '../../src/config.js';
import { openDb, type Db } from '../../src/db/client.js';
import { migrate } from '../../src/db/migrate.js';
import { recordTargetRepointed } from '../../src/events/audit.js';
import type { CheckFn, HealthResult } from '../../src/health/types.js';
import { loadLinkDetail } from '../../src/links/detail.js';
import {
  findLinkTargetState,
  insertTargetVersion,
  nextTargetVersion,
} from '../../src/links/targets.js';
import { fetchCsrfToken } from '../helpers/csrf.js';

let dir: string;
let db: Db;
let app: FastifyInstance;
let config: Config;
let healthResult: HealthResult;

function testConfig(databasePath: string): Config {
  return loadConfig({
    NODE_ENV: 'test',
    DATABASE_PATH: databasePath,
    BASE_URL: 'https://repoint.test',
    SESSION_SECRET: randomBytes(32).toString('hex'),
    IP_HASH_SECRET: randomBytes(32).toString('hex'),
    DEV_AUTH: '1',
    FREE_LINK_LIMIT: '10',
    FREE_REPOINT_LIMIT: '3',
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

function userCookie(githubId: string, login: string, plan = 'free'): string {
  const row = db
    .prepare('INSERT INTO users (github_id, login, plan) VALUES (?, ?, ?) RETURNING id')
    .get(githubId, login, plan) as { id: number };
  return `repoint_session=${createSession(db, row.id, config.sessionSecret).token}`;
}

async function mutate(
  method: 'POST' | 'PATCH',
  url: string,
  cookie: string,
  payload: Record<string, unknown>,
) {
  return app.inject({
    method,
    url,
    headers: {
      cookie,
      'content-type': 'application/json',
      'x-csrf-token': await fetchCsrfToken(app, cookie),
    },
    payload,
  });
}

async function createLink(
  cookie: string,
  slug: string,
  targetUrl = 'https://example.com/a',
  expiresAt?: string,
): Promise<void> {
  const payload: Record<string, unknown> = { slug, targetUrl };
  if (expiresAt) payload.expiresAt = expiresAt;
  const response = await mutate('POST', '/api/links', cookie, payload);
  expect(response.statusCode).toBe(201);
}

async function repoint(
  cookie: string,
  slug: string,
  targetUrl: string,
  confirmWarning = false,
): Promise<void> {
  const response = await mutate('PATCH', `/api/links/${slug}/target`, cookie, {
    targetUrl,
    confirmWarning,
  });
  expect(response.statusCode).toBe(200);
}

function page(cookie?: string, slug = 'acme-demo') {
  return app.inject({ method: 'GET', url: `/links/${slug}`, headers: cookie ? { cookie } : {} });
}

async function detail(cookie: string, slug = 'acme-demo') {
  const response = await app.inject({ method: 'GET', url: `/api/links/${slug}`, headers: { cookie } });
  return response;
}

interface HistoryItem {
  version: number;
  targetUrl: string;
  health: string;
  healthDetail: string | null;
  actorLogin: string | null;
  transitionFrom: number | null;
  isCurrent: boolean;
}

function historyItem(body: { history: HistoryItem[] }, version: number): HistoryItem {
  const item = body.history.find((candidate) => candidate.version === version);
  if (!item) throw new Error(`version ${version} is missing from the history`);
  return item;
}

beforeEach(async () => {
  dir = mkdtempSync(join(tmpdir(), 'repoint-detail-'));
  db = openDb(join(dir, 'test.db'));
  migrate(db);
  config = testConfig(join(dir, 'test.db'));
  healthResult = { status: 'ok', detail: 'reachable' };
  const checkTarget: CheckFn = async () => healthResult;
  app = await buildApp({ config, db, checkTarget });
});

afterEach(async () => {
  await app.close();
  db.close();
  rmSync(dir, { recursive: true, force: true });
});

describe('GET /links/:slug access', () => {
  it('redirects a signed-out visitor to /login', async () => {
    const response = await page();
    expect(response.statusCode).toBe(302);
    expect(response.headers.location).toBe('/login');
  });

  it('returns 404 for an unknown slug', async () => {
    const response = await detail(await devCookie(), 'missing-link');
    expect(response.statusCode).toBe(404);
    expect(response.json()).toEqual({ error: 'not_found' });
  });

  it('returns 404 for a soft-deleted link', async () => {
    const cookie = await devCookie();
    await createLink(cookie, 'acme-demo');
    db.prepare("UPDATE links SET deleted_at = '2026-01-01T00:00:00.000Z' WHERE slug = 'acme-demo'").run();

    expect((await detail(cookie)).statusCode).toBe(404);
  });

  it('returns 403 for a non-owner without leaking the target', async () => {
    await createLink(await devCookie(), 'acme-demo', 'https://example.com/secret-target');
    const response = await detail(userCookie('u2', 'bob'));
    expect(response.statusCode).toBe(403);
    expect(response.json()).toEqual({ error: 'forbidden' });
    expect(response.body).not.toContain('https://example.com/secret-target');
  });

  it('returns the owner summary, history and the v1 to v2 transition', async () => {
    const cookie = await devCookie();
    await createLink(cookie, 'acme-demo', 'https://example.com/a');
    await repoint(cookie, 'acme-demo', 'https://example.com/b');

    const response = await detail(cookie);
    expect(response.statusCode).toBe(200);
    const body = response.json();
    expect(body.link).toMatchObject({
      slug: 'acme-demo',
      shortUrl: 'https://repoint.test/acme-demo',
      repointsLeft: 2,
      repointLimit: 3,
      target: { version: 2, url: 'https://example.com/b', health: 'ok' },
    });
    expect(body.history.map((item: HistoryItem) => item.version)).toEqual([1, 2]);
    expect(historyItem(body, 2)).toMatchObject({
      targetUrl: 'https://example.com/b',
      actorLogin: 'dev',
      healthDetail: 'reachable',
      transitionFrom: 1,
      isCurrent: true,
    });
    expect(historyItem(body, 1).isCurrent).toBe(false);
  });

  it('reports expiry only when the link expires', async () => {
    const cookie = await devCookie();
    await createLink(cookie, 'expiring', 'https://example.com/a', '2030-01-02T03:04:00.000Z');
    await createLink(cookie, 'forever', 'https://example.com/b');

    expect((await detail(cookie, 'expiring')).json().link).toMatchObject({
      expiresAt: '2030-01-02T03:04:00.000Z',
      expired: false,
    });
    expect((await detail(cookie, 'forever')).json().link.expiresAt).toBeNull();
  });
});

describe('GET /links/:slug repoint states', () => {
  it('warns before the third and final repoint', async () => {
    const cookie = await devCookie();
    await createLink(cookie, 'acme-demo');
    await repoint(cookie, 'acme-demo', 'https://example.com/b');
    await repoint(cookie, 'acme-demo', 'https://example.com/c');

    const response = await detail(cookie);
    expect(response.statusCode).toBe(200);
    expect(response.json().link).toMatchObject({
      lastRepointWarning: true,
      repointsLeft: 1,
      limitReached: false,
    });
  });

  it('disables repointing at the limit', async () => {
    const cookie = await devCookie();
    await createLink(cookie, 'acme-demo');
    for (const targetUrl of ['https://example.com/b', 'https://example.com/c', 'https://example.com/d']) {
      await repoint(cookie, 'acme-demo', targetUrl);
    }

    const response = await detail(cookie);
    expect(response.statusCode).toBe(200);
    expect(response.json().link).toMatchObject({
      repointsLeft: 0,
      limitReached: true,
      lastRepointWarning: false,
      repointDisabled: true,
    });
  });

  it('shows unlimited repoints and no numeric cap for a paid plan', async () => {
    const cookie = userCookie('u-pro', 'pro-user', 'pro');
    await createLink(cookie, 'acme-demo');
    db.prepare("UPDATE links SET repoint_count = 5 WHERE slug = 'acme-demo'").run();

    const response = await detail(cookie);
    expect(response.statusCode).toBe(200);
    expect(response.json().link).toMatchObject({
      repointsLeft: null,
      repointLimit: null,
      repointDisabled: false,
    });
  });

  it('keeps a confirmed warned target in the history with its actor and detail', async () => {
    const cookie = await devCookie();
    await createLink(cookie, 'acme-demo');
    healthResult = { status: 'warn', detail: 'target returned 404' };
    await repoint(cookie, 'acme-demo', 'https://example.com/b', true);

    const v2 = historyItem((await detail(cookie)).json(), 2);
    expect(v2).toMatchObject({ health: 'warn', healthDetail: 'target returned 404', actorLogin: 'dev' });
  });

  it('renders an unreadable audit payload as a row without a transition', async () => {
    const cookie = await devCookie();
    await createLink(cookie, 'acme-demo');
    await repoint(cookie, 'acme-demo', 'https://example.com/b');
    db.prepare("UPDATE events SET payload_json = '{not json' WHERE link_id = (SELECT id FROM links WHERE slug = 'acme-demo')").run();

    const response = await detail(cookie);
    expect(response.statusCode).toBe(200);
    const v2 = historyItem(response.json(), 2);
    expect(v2.transitionFrom).toBeNull();
    expect(v2.actorLogin).toBe('dev');
  });
});

describe('loadLinkDetail snapshot', () => {
  it('reads one snapshot when a repoint commits between the header and the history', async () => {
    const cookie = await devCookie();
    await createLink(cookie, 'acme-demo', 'https://example.com/a');
    await repoint(cookie, 'acme-demo', 'https://example.com/b');
    const viewer = db.prepare("SELECT id FROM users WHERE login = 'dev'").get() as { id: number };

    // A second connection is the writer the issue describes: WAL lets it commit
    // while the detail read still holds its snapshot.
    const writer = openDb(join(dir, 'test.db'));
    const realPrepare = db.prepare.bind(db);
    let committed = false;
    const prepare = vi.spyOn(db, 'prepare').mockImplementation(((sql: string) => {
      // listTargetVersions is the first read after the header; commit a v3
      // repoint exactly in the window the issue describes.
      if (!committed && sql.includes('WHERE t.link_id = ?')) {
        committed = true;
        const state = findLinkTargetState(writer, 'acme-demo');
        if (!state) throw new Error('seeded link disappeared');
        writer.transaction(() => {
          const version = nextTargetVersion(writer, state.linkId);
          const target = insertTargetVersion(writer, {
            linkId: state.linkId,
            version,
            targetUrl: 'https://example.com/c',
            createdBy: viewer.id,
            health: { status: 'ok', detail: 'reachable' },
            checkedAt: new Date().toISOString(),
          });
          writer
            .prepare(
              'UPDATE links SET active_target_id = ?, repoint_count = repoint_count + 1 WHERE id = ?',
            )
            .run(target.id, state.linkId);
          recordTargetRepointed(writer, {
            linkId: state.linkId,
            userId: viewer.id,
            oldTargetId: state.activeTargetId,
            newTargetId: target.id,
            oldVersion: state.activeVersion,
            newVersion: target.version,
            health: { status: 'ok', detail: 'reachable' },
          });
        })();
      }
      return realPrepare(sql);
    }) as Db['prepare']);

    const outcome = (() => {
      try {
        return loadLinkDetail(db, 'acme-demo', viewer.id);
      } finally {
        prepare.mockRestore();
        writer.close();
      }
    })();

    expect(committed).toBe(true);
    expect(outcome.status).toBe('ok');
    if (outcome.status !== 'ok') return;
    // Summary and history agree: both stop at v2.
    expect(outcome.detail.activeVersion).toBe(2);
    expect(outcome.detail.repointCount).toBe(1);
    expect(outcome.detail.targets.map((t) => t.version)).toEqual([1, 2]);
    expect(outcome.detail.targets.at(-1)?.id).toBe(outcome.detail.activeTargetId);
    expect(outcome.detail.events).toHaveLength(1);

    // The snapshot ends with the call: the next read serves the committed repoint.
    const reread = loadLinkDetail(db, 'acme-demo', viewer.id);
    expect(reread.status).toBe('ok');
    if (reread.status !== 'ok') return;
    expect(reread.detail.activeVersion).toBe(3);
    expect(reread.detail.targets.map((t) => t.version)).toEqual([1, 2, 3]);
    expect(reread.detail.events).toHaveLength(2);
  });
});
