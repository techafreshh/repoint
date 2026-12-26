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
import { fetchCsrfToken } from '../helpers/csrf.js';

let dir: string;
let db: Db;
let app: FastifyInstance;
let config: Config;
let healthCalls: string[];
let healthResult: { status: 'ok' | 'warn' | 'error'; detail: string };

function testConfig(databasePath: string): Config {
  return loadConfig({
    NODE_ENV: 'test',
    DATABASE_PATH: databasePath,
    BASE_URL: 'http://localhost:3000',
    SESSION_SECRET: randomBytes(32).toString('hex'),
    IP_HASH_SECRET: randomBytes(32).toString('hex'),
    DEV_AUTH: '1',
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

async function post(cookie: string, payload: Record<string, unknown>) {
  return app.inject({
    method: 'POST',
    url: '/api/links',
    headers: {
      cookie,
      'content-type': 'application/json',
      'x-csrf-token': await fetchCsrfToken(app, cookie),
    },
    payload,
  });
}

function storedLink(slug: string): { slug: string; expiresAt: string | null } | undefined {
  return db.prepare('SELECT slug, expires_at AS expiresAt FROM links WHERE slug = ?').get(slug) as
    | { slug: string; expiresAt: string | null }
    | undefined;
}

function targetRow(slug: string): {
  healthStatus: string | null;
  healthDetail: string | null;
  checkedAt: string | null;
} {
  return db
    .prepare(
      `SELECT t.health_status AS healthStatus, t.health_detail AS healthDetail,
              t.health_checked_at AS checkedAt
       FROM link_targets t JOIN links l ON l.id = t.link_id
       WHERE l.slug = ? AND t.version = 1`,
    )
    .get(slug) as { healthStatus: string | null; healthDetail: string | null; checkedAt: string | null };
}

beforeEach(async () => {
  dir = mkdtempSync(join(tmpdir(), 'repoint-create-'));
  db = openDb(join(dir, 'test.db'));
  migrate(db);
  config = testConfig(join(dir, 'test.db'));
  healthCalls = [];
  healthResult = { status: 'ok', detail: 'reachable' };
  const checkTarget: CheckFn = async (url) => {
    healthCalls.push(url);
    return healthResult;
  };
  app = await buildApp({ config, db, checkTarget });
});

afterEach(async () => {
  await app.close();
  db.close();
  rmSync(dir, { recursive: true, force: true });
});

describe('link creation acceptance', () => {
  it('creates acme-demo for a user with no active link and reports 3 repoints left', async () => {
    const response = await post(await devCookie(), {
      slug: 'acme-demo',
      targetUrl: 'https://example.com/demo',
    });
    expect(response.statusCode).toBe(201);
    expect(response.json()).toEqual({
      slug: 'acme-demo',
      shortUrl: 'http://localhost:3000/acme-demo',
      activeTarget: { version: 1, url: 'https://example.com/demo' },
      repointsRemaining: 3,
    });
  });

  it('reports slug_taken when another account creates ACME-DEMO', async () => {
    expect(
      (await post(await devCookie(), { slug: 'acme-demo', targetUrl: 'https://example.com/a' }))
        .statusCode,
    ).toBe(201);

    const response = await post(userCookie('u2', 'bob'), {
      slug: 'ACME-DEMO',
      targetUrl: 'https://example.com/b',
    });
    expect(response.statusCode).toBe(409);
    expect(response.json()).toEqual({ error: 'slug_taken' });
  });

  it('reports slug_taken before free_link_limit for the same account', async () => {
    const cookie = await devCookie();
    expect(
      (await post(cookie, { slug: 'acme-demo', targetUrl: 'https://example.com/a' })).statusCode,
    ).toBe(201);

    const duplicate = await post(cookie, { slug: 'ACME-DEMO', targetUrl: 'https://example.com/b' });
    expect(duplicate.statusCode).toBe(409);
    expect(duplicate.json()).toEqual({ error: 'slug_taken' });
  });

  it.each(['healthz', 'HeAlThZ', 'links', 'FAVICON', 'dev-login'])(
    'rejects the reserved slug %s',
    async (slug) => {
      const response = await post(await devCookie(), { slug, targetUrl: 'https://example.com' });
      expect(response.statusCode).toBe(400);
      expect(response.json()).toEqual({ error: 'reserved_slug' });
    },
  );

  it.each(['javascript:alert(1)', 'data:text/html,hello', 'ftp://example.com', 'file:///etc/passwd'])(
    'rejects the target %s',
    async (targetUrl) => {
      const response = await post(await devCookie(), { slug: 'acme-demo', targetUrl });
      expect(response.statusCode).toBe(400);
      expect(response.json()).toEqual({ error: 'invalid_target' });
    },
  );

  it.each(['ab', '-demo', 'demo-', 'has space', 'bad_slug', 'a'.repeat(41)])(
    'rejects the invalid slug %j',
    async (slug) => {
      const response = await post(await devCookie(), { slug, targetUrl: 'https://example.com' });
      expect(response.statusCode).toBe(400);
      expect(response.json()).toEqual({ error: 'invalid_slug' });
    },
  );

  it('rejects an empty slug instead of generating one', async () => {
    const response = await post(await devCookie(), { slug: '', targetUrl: 'https://example.com' });
    expect(response.statusCode).toBe(400);
    expect(response.json()).toEqual({ error: 'invalid_slug' });
  });

  it('rejects a second active link on the free plan', async () => {
    const cookie = await devCookie();
    expect(
      (await post(cookie, { slug: 'first-link', targetUrl: 'https://example.com/a' })).statusCode,
    ).toBe(201);

    const response = await post(cookie, { slug: 'second-link', targetUrl: 'https://example.com/b' });
    expect(response.statusCode).toBe(409);
    expect(response.json()).toEqual({ error: 'free_link_limit' });
  });
});

describe('initial target health', () => {
  it('probes the first target once and stores the outcome on v1', async () => {
    healthResult = { status: 'warn', detail: 'login required (example.com)' };
    const cookie = await devCookie();

    const response = await post(cookie, {
      slug: 'acme-demo',
      targetUrl: 'https://example.com/demo',
    });
    expect(response.statusCode).toBe(201);
    expect(healthCalls).toEqual(['https://example.com/demo']);

    const target = targetRow('acme-demo');
    expect(target.healthStatus).toBe('warn');
    expect(target.healthDetail).toBe('login required (example.com)');
    expect(target.checkedAt).toMatch(/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}Z$/);

    const list = await app.inject({ method: 'GET', url: '/api/links', headers: { cookie } });
    expect(list.json().items).toContainEqual(
      expect.objectContaining({ slug: 'acme-demo', health: 'warn' }),
    );

    const detail = await app.inject({
      method: 'GET',
      url: '/api/links/acme-demo',
      headers: { cookie },
    });
    expect(detail.statusCode).toBe(200);
    expect(detail.json().link.target).toMatchObject({
      health: 'warn',
      healthDetail: 'login required (example.com)',
    });
  });

  it('creates the link even when the probe errors', async () => {
    healthResult = { status: 'error', detail: 'unreachable: ECONNREFUSED' };

    const response = await post(await devCookie(), {
      slug: 'acme-demo',
      targetUrl: 'https://example.com/down',
    });
    expect(response.statusCode).toBe(201);
    expect(targetRow('acme-demo')).toMatchObject({
      healthStatus: 'error',
      healthDetail: 'unreachable: ECONNREFUSED',
    });
  });

  it('probes the serialized target the redirect will use', async () => {
    const response = await post(await devCookie(), {
      slug: 'emoji',
      targetUrl: 'https://example.com/😀',
    });
    expect(response.statusCode).toBe(201);
    expect(healthCalls).toEqual(['https://example.com/%F0%9F%98%80']);
  });

  it('does not probe a create rejected by the slug or the plan limit', async () => {
    const cookie = await devCookie();
    expect(
      (await post(cookie, { slug: 'acme-demo', targetUrl: 'https://example.com/a' })).statusCode,
    ).toBe(201);
    healthCalls = [];

    const duplicate = await post(cookie, { slug: 'ACME-DEMO', targetUrl: 'https://example.com/b' });
    expect(duplicate.statusCode).toBe(409);
    expect(duplicate.json()).toEqual({ error: 'slug_taken' });

    const overLimit = await post(cookie, {
      slug: 'second-link',
      targetUrl: 'https://example.com/c',
    });
    expect(overLimit.statusCode).toBe(409);
    expect(overLimit.json()).toEqual({ error: 'free_link_limit' });

    expect(healthCalls).toEqual([]);
  });
});

describe('link creation storage', () => {
  it('stores an uppercase slug lowercased', async () => {
    const response = await post(await devCookie(), {
      slug: 'ACME-Demo',
      targetUrl: 'https://example.com',
    });
    expect(response.statusCode).toBe(201);
    expect(response.json().slug).toBe('acme-demo');
    expect(storedLink('acme-demo')?.slug).toBe('acme-demo');
  });

  it('treats a legacy mixed-case row as a duplicate', async () => {
    const ownerId = db
      .prepare("INSERT INTO users (github_id, login) VALUES ('legacy', 'legacy') RETURNING id")
      .get() as { id: number };
    db.prepare("INSERT INTO links (user_id, slug) VALUES (?, 'Legacy')").run(ownerId.id);

    const response = await post(await devCookie(), {
      slug: 'legacy',
      targetUrl: 'https://example.com',
    });
    expect(response.statusCode).toBe(409);
    expect(response.json()).toEqual({ error: 'slug_taken' });
  });

  it('generates an 8-character slug when the field is omitted', async () => {
    const response = await post(await devCookie(), { targetUrl: 'https://example.com/random' });
    expect(response.statusCode).toBe(201);
    const body = response.json() as { slug: string; shortUrl: string };
    expect(body.slug).toMatch(/^[a-z0-9]{8}$/);
    expect(body.shortUrl).toBe(`http://localhost:3000/${body.slug}`);
    expect(storedLink(body.slug)).toBeTruthy();
  });

  it('normalizes expiresAt to UTC and stores null when omitted', async () => {
    const expiring = await post(userCookie('u-exp', 'expiring'), {
      slug: 'expiring',
      targetUrl: 'https://example.com',
      expiresAt: '2030-01-02T03:04:05+02:00',
    });
    expect(expiring.statusCode).toBe(201);
    expect(storedLink('expiring')?.expiresAt).toBe('2030-01-02T01:04:05.000Z');

    const forever = await post(userCookie('u-null', 'forever'), {
      slug: 'forever',
      targetUrl: 'https://example.com',
      expiresAt: null,
    });
    expect(forever.statusCode).toBe(201);
    expect(storedLink('forever')?.expiresAt).toBeNull();
  });

  it.each(['tomorrow', '2030-01-02', '2030-01-02T03:04:05', 42, '2030-04-31T00:00:00Z', '2031-02-29T00:00:00Z'])(
    'rejects the expiry %j',
    async (expiresAt) => {
      const response = await post(await devCookie(), {
        slug: 'later',
        targetUrl: 'https://example.com',
        expiresAt,
      });
      expect(response.statusCode).toBe(400);
      expect(response.json()).toEqual({ error: 'invalid_expiry' });
    },
  );

  it('rejects a past expiry and stores no link', async () => {
    const response = await post(await devCookie(), {
      slug: 'past-expiry',
      targetUrl: 'https://example.com',
      expiresAt: new Date(Date.now() - 60_000).toISOString(),
    });
    expect(response.statusCode).toBe(400);
    expect(response.json()).toEqual({ error: 'invalid_expiry' });
    expect(storedLink('past-expiry')).toBeUndefined();
  });

  it('rejects calendar overflow but keeps a real leap day', async () => {
    const overflow = await post(await devCookie(), {
      slug: 'rolled-expiry',
      targetUrl: 'https://example.com',
      expiresAt: '2030-02-31T00:00:00Z',
    });
    expect(overflow.statusCode).toBe(400);
    expect(overflow.json()).toEqual({ error: 'invalid_expiry' });
    expect(storedLink('rolled-expiry')).toBeUndefined();

    const leap = await post(userCookie('u-leap', 'leap'), {
      slug: 'leap-day',
      targetUrl: 'https://example.com',
      expiresAt: '2032-02-29T00:00:00Z',
    });
    expect(leap.statusCode).toBe(201);
    expect(storedLink('leap-day')?.expiresAt).toBe('2032-02-29T00:00:00.000Z');
  });

  it('accepts a 2048-character target and rejects 2049', async () => {
    const cookie = await devCookie();
    const prefix = 'https://example.com/';

    const tooLong = prefix + 'a'.repeat(2049 - prefix.length);
    const rejected = await post(cookie, { slug: 'long-link', targetUrl: tooLong });
    expect(rejected.statusCode).toBe(400);
    expect(rejected.json()).toEqual({ error: 'invalid_target' });

    const exact = prefix + 'a'.repeat(2048 - prefix.length);
    const accepted = await post(cookie, { slug: 'long-link', targetUrl: exact });
    expect(accepted.statusCode).toBe(201);
    expect(accepted.json().activeTarget.url).toBe(exact);
  });

  it('frees the free slot when the first link is soft-deleted', async () => {
    const cookie = await devCookie();
    expect(
      (await post(cookie, { slug: 'first-link', targetUrl: 'https://example.com/a' })).statusCode,
    ).toBe(201);

    db.prepare("UPDATE links SET deleted_at = ? WHERE slug = 'first-link'").run(
      new Date().toISOString(),
    );

    const response = await post(cookie, { slug: 'second-link', targetUrl: 'https://example.com/b' });
    expect(response.statusCode).toBe(201);
  });

  it('frees the free slot when the first link expires, and the replacement occupies it', async () => {
    const cookie = await devCookie();
    expect(
      (
        await post(cookie, {
          slug: 'first-link',
          targetUrl: 'https://example.com/a',
          expiresAt: new Date(Date.now() + 60_000).toISOString(),
        })
      ).statusCode,
    ).toBe(201);

    // The API rejects past expiries, so an already-expired fixture is aged directly.
    db.prepare('UPDATE links SET expires_at = ? WHERE slug = ?').run(
      new Date(Date.now() - 60_000).toISOString(),
      'first-link',
    );
    expect((await app.inject({ method: 'GET', url: '/first-link' })).statusCode).toBe(410);

    const replacement = await post(cookie, {
      slug: 'second-link',
      targetUrl: 'https://example.com/b',
    });
    expect(replacement.statusCode).toBe(201);

    const third = await post(cookie, { slug: 'third-link', targetUrl: 'https://example.com/c' });
    expect(third.statusCode).toBe(409);
    expect(third.json()).toEqual({ error: 'free_link_limit' });
  });

  it('does not limit a non-free plan', async () => {
    const cookie = userCookie('u-pro', 'pro-user', 'pro');
    const first = await post(cookie, { slug: 'pro-one', targetUrl: 'https://example.com/a' });
    expect(first.statusCode).toBe(201);
    expect(first.json().repointsRemaining).toBeNull();
    expect((await post(cookie, { slug: 'pro-two', targetUrl: 'https://example.com/b' })).statusCode).toBe(201);
  });

  it('honors a numeric override on a non-free plan', async () => {
    const cookie = userCookie('u-pro-capped', 'pro-capped', 'pro');
    db.prepare("UPDATE users SET link_limit_override = 1 WHERE github_id = 'u-pro-capped'").run();

    expect(
      (await post(cookie, { slug: 'pro-capped-one', targetUrl: 'https://example.com/a' })).statusCode,
    ).toBe(201);

    const second = await post(cookie, { slug: 'pro-capped-two', targetUrl: 'https://example.com/b' });
    expect(second.statusCode).toBe(409);
    expect(second.json()).toEqual({ error: 'free_link_limit' });
  });
});
