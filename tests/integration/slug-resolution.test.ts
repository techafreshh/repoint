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
import { csrfHeaders } from '../helpers/csrf.js';

const NO_STORE = 'no-store, no-cache, must-revalidate, max-age=0, private';
const SEEDED_TARGET = 'https://example.com/mixed';

let dir: string;
let db: Db;
let app: FastifyInstance;
let config: Config;
let cookie: string;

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

function userCookie(githubId: string, login: string): string {
  const row = db
    .prepare('INSERT INTO users (github_id, login) VALUES (?, ?) RETURNING id')
    .get(githubId, login) as { id: number };
  return `repoint_session=${createSession(db, row.id, config.sessionSecret).token}`;
}

function devUserId(): number {
  return (db.prepare("SELECT id FROM users WHERE github_id = 'dev-local'").get() as { id: number }).id;
}

/**
 * Seeds the state the API cannot produce: a mixed-case slug written straight
 * to SQLite, with its first target version already active.
 */
function seedMixedCaseLink(): { linkId: number; targetId: number } {
  const ownerId = devUserId();
  const link = db
    .prepare("INSERT INTO links (user_id, slug) VALUES (?, 'MixedCase') RETURNING id")
    .get(ownerId) as { id: number };
  const target = db
    .prepare(
      'INSERT INTO link_targets (link_id, version, target_url, created_by) VALUES (?, 1, ?, ?) RETURNING id',
    )
    .get(link.id, SEEDED_TARGET, ownerId) as { id: number };
  db.prepare('UPDATE links SET active_target_id = ? WHERE id = ?').run(target.id, link.id);
  return { linkId: link.id, targetId: target.id };
}

function get(url: string, sessionCookie?: string) {
  return app.inject({
    method: 'GET',
    url,
    headers: sessionCookie ? { cookie: sessionCookie } : {},
  });
}

async function postLink(slug: string) {
  return app.inject({
    method: 'POST',
    url: '/api/links',
    headers: { ...(await csrfHeaders(app, cookie)), 'content-type': 'application/json' },
    payload: { slug, targetUrl: 'https://example.com/a' },
  });
}

beforeEach(async () => {
  dir = mkdtempSync(join(tmpdir(), 'repoint-slug-resolution-'));
  db = openDb(join(dir, 'test.db'));
  migrate(db);
  config = testConfig(join(dir, 'test.db'));
  const checkTarget: CheckFn = async () => ({ status: 'ok', detail: 'reachable' });
  app = await buildApp({ config, db, checkTarget });
  cookie = await devCookie();
});

afterEach(async () => {
  await app.close();
  db.close();
  rmSync(dir, { recursive: true, force: true });
});

describe('redirect resolves a stored mixed-case slug in every requested case', () => {
  it('answers 302 for all cases and logs each hit against the seeded target', async () => {
    const { linkId, targetId } = seedMixedCaseLink();

    for (const url of ['/MixedCase', '/mixedcase', '/MIXEDCASE', '/mIxEdCaSe']) {
      const response = await get(url);
      expect(response.statusCode, url).toBe(302);
      expect(response.headers.location, url).toBe(SEEDED_TARGET);
      expect(response.headers['cache-control'], url).toBe(NO_STORE);
    }

    const head = await app.inject({ method: 'HEAD', url: '/MIXEDCASE' });
    expect(head.statusCode).toBe(302);
    expect(head.headers.location).toBe(SEEDED_TARGET);
    expect(head.headers['cache-control']).toBe(NO_STORE);
    expect(head.body).toBe('');

    const hits = db
      .prepare('SELECT link_id AS linkId, target_id AS targetId, status, method FROM hits ORDER BY id')
      .all();
    expect(hits).toEqual([
      { linkId, targetId, status: 302, method: 'GET' },
      { linkId, targetId, status: 302, method: 'GET' },
      { linkId, targetId, status: 302, method: 'GET' },
      { linkId, targetId, status: 302, method: 'GET' },
      { linkId, targetId, status: 302, method: 'HEAD' },
    ]);
  });

  it('does not over-match slugs that differ by more than case', async () => {
    seedMixedCaseLink();
    expect((await get('/mixed')).statusCode).toBe(404);
    expect((await get('/mixedcase-2')).statusCode).toBe(404);
  });
});

describe('owner surfaces resolve the stored mixed-case slug at lowercase', () => {
  it('serves the detail page, exports, QR, repoint and the repointed redirect', async () => {
    seedMixedCaseLink();

    const detail = await get('/api/links/mixedcase', cookie);
    expect(detail.statusCode).toBe(200);
    expect(detail.json().link).toMatchObject({
      slug: 'MixedCase',
      shortUrl: 'https://repoint.test/MixedCase',
    });

    const hitsJson = await get('/api/links/mixedcase/hits.json', cookie);
    expect(hitsJson.statusCode).toBe(200);

    const qr = await get('/api/links/mixedcase/qr.svg', cookie);
    expect(qr.statusCode).toBe(200);
    expect(qr.headers['content-disposition']).toContain('MixedCase-qr.svg');

    const repointed = await app.inject({
      method: 'PATCH',
      url: '/api/links/mixedcase/target',
      headers: { ...(await csrfHeaders(app, cookie)), 'content-type': 'application/json' },
      payload: { targetUrl: 'https://example.com/next' },
    });
    expect(repointed.statusCode).toBe(200);
    const body = repointed.json() as { slug: string; activeTarget: { version: number } };
    expect(body.slug).toBe('MixedCase');
    expect(body.activeTarget.version).toBe(2);

    const afterRepoint = await get('/MIXEDCASE');
    expect(afterRepoint.statusCode).toBe(302);
    expect(afterRepoint.headers.location).toBe('https://example.com/next');
  });

  it('does not bypass ownership checks', async () => {
    seedMixedCaseLink();
    const stranger = userCookie('u2', 'bob');

    expect((await get('/api/links/mixedcase', stranger)).statusCode).toBe(403);
    expect((await get('/api/links/mixedcase/qr.svg', stranger)).statusCode).toBe(403);
  });
});

describe('mutation surfaces resolve the stored mixed-case slug at lowercase', () => {
  it('soft-deletes the link by its lowercase name and answers 410 in every case', async () => {
    seedMixedCaseLink();

    const deleted = await app.inject({
      method: 'DELETE',
      url: '/api/links/mixedcase',
      headers: await csrfHeaders(app, cookie),
    });
    expect(deleted.statusCode).toBe(204);

    expect((await get('/mixedcase')).statusCode).toBe(410);
    expect((await get('/MixedCase')).statusCode).toBe(410);
    expect((await get('/api/links/mixedcase', cookie)).statusCode).toBe(404);
  });

  it('still rejects creating a slug that differs only by case', async () => {
    seedMixedCaseLink();

    for (const slug of ['mixedcase', 'MIXEDCASE', 'MixedCase']) {
      const response = await postLink(slug);
      expect(response.statusCode, slug).toBe(409);
      expect(response.json()).toEqual({ error: 'slug_taken' });
    }
  });
});

describe('normal writes stay canonical and readable in any case', () => {
  it('stores a created slug lowercase and redirects its uppercase URL', async () => {
    const created = await postLink('Lower-Demo');
    expect(created.statusCode).toBe(201);
    expect((created.json() as { slug: string }).slug).toBe('lower-demo');

    const response = await get('/LOWER-DEMO');
    expect(response.statusCode).toBe(302);
    expect(response.headers.location).toBe('https://example.com/a');
  });
});
