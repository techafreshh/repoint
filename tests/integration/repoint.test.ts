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
import type { CheckFn, HealthResult } from '../../src/health/types.js';
import { fetchCsrfToken } from '../helpers/csrf.js';

let dir: string;
let db: Db;
let app: FastifyInstance;
let config: Config;
let healthCalls: string[];
let healthResult: HealthResult;

interface LinkRow {
  id: number;
  activeTargetId: number | null;
  repointCount: number;
}

interface TargetRow {
  id: number;
  version: number;
  targetUrl: string;
  healthStatus: string | null;
  healthDetail: string | null;
}

function testConfig(databasePath: string): Config {
  return loadConfig({
    NODE_ENV: 'test',
    DATABASE_PATH: databasePath,
    BASE_URL: 'http://localhost:3000',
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

async function createLink(cookie: string, slug: string, targetUrl: string): Promise<void> {
  const response = await mutate('POST', '/api/links', cookie, { slug, targetUrl });
  expect(response.statusCode).toBe(201);
  // Creation probes v1 itself; these tests count only repoint probes.
  healthCalls.length = 0;
}

async function repoint(cookie: string, slug: string, payload: Record<string, unknown>) {
  return mutate('PATCH', `/api/links/${slug}/target`, cookie, payload);
}

function linkRow(slug: string): LinkRow {
  return db
    .prepare(
      'SELECT id, active_target_id AS activeTargetId, repoint_count AS repointCount FROM links WHERE slug = ?',
    )
    .get(slug) as LinkRow;
}

function targetRows(slug: string): TargetRow[] {
  return db
    .prepare(
      `SELECT t.id, t.version, t.target_url AS targetUrl,
              t.health_status AS healthStatus, t.health_detail AS healthDetail
       FROM link_targets t JOIN links l ON l.id = t.link_id
       WHERE l.slug = ? ORDER BY t.version`,
    )
    .all(slug) as TargetRow[];
}

function eventRows(linkId: number): { type: string; payload: Record<string, unknown> }[] {
  return (
    db
      .prepare('SELECT type, payload_json AS payloadJson FROM events WHERE link_id = ? ORDER BY id')
      .all(linkId) as { type: string; payloadJson: string }[]
  ).map((row) => ({ type: row.type, payload: JSON.parse(row.payloadJson) as Record<string, unknown> }));
}

beforeEach(async () => {
  dir = mkdtempSync(join(tmpdir(), 'repoint-repoint-'));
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

describe('repoint acceptance', () => {
  it('appends version 2, flips the active target and redirects to it', async () => {
    const cookie = await devCookie();
    await createLink(cookie, 'acme-demo', 'https://example.com/a');

    const response = await repoint(cookie, 'acme-demo', { targetUrl: 'https://example.com/b' });
    expect(response.statusCode).toBe(200);
    expect(response.json()).toEqual({
      slug: 'acme-demo',
      shortUrl: 'http://localhost:3000/acme-demo',
      activeTarget: { version: 2, url: 'https://example.com/b', health: 'ok' },
      repointsRemaining: 2,
    });

    const targets = targetRows('acme-demo');
    expect(targets.map((target) => target.version)).toEqual([1, 2]);
    expect(linkRow('acme-demo').activeTargetId).toBe(targets[1]?.id);
    expect(linkRow('acme-demo').repointCount).toBe(1);

    const redirect = await app.inject({ method: 'GET', url: '/acme-demo' });
    expect(redirect.statusCode).toBe(302);
    expect(redirect.headers.location).toBe('https://example.com/b');
  });

  it('keeps existing hits and the old target row attached to version 1', async () => {
    const cookie = await devCookie();
    await createLink(cookie, 'acme-demo', 'https://example.com/a');
    const link = linkRow('acme-demo');
    const [v1] = targetRows('acme-demo');
    if (!v1) throw new Error('missing version 1');
    db.prepare("INSERT INTO hits (link_id, target_id, path) VALUES (?, ?, '/acme-demo')").run(
      link.id,
      v1.id,
    );

    expect((await repoint(cookie, 'acme-demo', { targetUrl: 'https://example.com/b' })).statusCode).toBe(200);

    const hit = db.prepare('SELECT target_id AS targetId FROM hits').get() as { targetId: number };
    expect(hit.targetId).toBe(v1.id);
    expect(targetRows('acme-demo')[0]?.targetUrl).toBe('https://example.com/a');
  });

  it('rejects the active target as a no-op without probing or writing', async () => {
    const cookie = await devCookie();
    await createLink(cookie, 'acme-demo', 'https://example.com/b');

    for (const targetUrl of ['https://example.com/b', 'https://EXAMPLE.com/b']) {
      const response = await repoint(cookie, 'acme-demo', { targetUrl });
      expect(response.statusCode).toBe(400);
      expect(response.json()).toEqual({ error: 'no_op' });
    }
    expect(healthCalls).toEqual([]);
    expect(targetRows('acme-demo')).toHaveLength(1);
    expect(eventRows(linkRow('acme-demo').id)).toEqual([]);
  });

  it('rejects an unsafe URL before any health probe', async () => {
    const cookie = await devCookie();
    await createLink(cookie, 'acme-demo', 'https://example.com/a');

    const response = await repoint(cookie, 'acme-demo', { targetUrl: 'javascript:alert(1)' });
    expect(response.statusCode).toBe(400);
    expect(response.json()).toEqual({ error: 'invalid_target' });
    expect(healthCalls).toEqual([]);
  });

  it('returns 404 for an unknown slug', async () => {
    const response = await repoint(await devCookie(), 'missing-link', {
      targetUrl: 'https://example.com/b',
    });
    expect(response.statusCode).toBe(404);
    expect(response.json()).toEqual({ error: 'not_found' });
  });

  it('returns 403 when another account repoints the link', async () => {
    await createLink(await devCookie(), 'acme-demo', 'https://example.com/a');
    const response = await repoint(userCookie('u2', 'bob'), 'acme-demo', {
      targetUrl: 'https://example.com/b',
    });
    expect(response.statusCode).toBe(403);
    expect(response.json()).toEqual({ error: 'forbidden' });
    expect(healthCalls).toEqual([]);
  });

  it('returns 401 without a session', async () => {
    const response = await app.inject({
      method: 'PATCH',
      url: '/api/links/acme-demo/target',
      headers: { 'content-type': 'application/json' },
      payload: { targetUrl: 'https://example.com/b' },
    });
    expect(response.statusCode).toBe(401);
    expect(response.json()).toEqual({ error: 'unauthorized' });
  });

  it('returns 403 without the CSRF header', async () => {
    const cookie = await devCookie();
    await createLink(cookie, 'acme-demo', 'https://example.com/a');
    const response = await app.inject({
      method: 'PATCH',
      url: '/api/links/acme-demo/target',
      headers: { cookie, 'content-type': 'application/json' },
      payload: { targetUrl: 'https://example.com/b' },
    });
    expect(response.statusCode).toBe(403);
    expect(response.json()).toEqual({ error: 'csrf' });
  });

  it.each([
    ['warn', 'target returned 404'],
    ['error', 'connection refused'],
  ] as const)('returns 422 on a %s health result without confirmation', async (status, detail) => {
    const cookie = await devCookie();
    await createLink(cookie, 'acme-demo', 'https://example.com/a');
    healthResult = { status, detail };

    const response = await repoint(cookie, 'acme-demo', { targetUrl: 'https://example.com/b' });
    expect(response.statusCode).toBe(422);
    expect(response.json()).toEqual({ error: 'health_warning', health: { status, detail } });
    expect(targetRows('acme-demo')).toHaveLength(1);
    expect(linkRow('acme-demo').repointCount).toBe(0);
    expect(eventRows(linkRow('acme-demo').id)).toEqual([]);

    const redirect = await app.inject({ method: 'GET', url: '/acme-demo' });
    expect(redirect.headers.location).toBe('https://example.com/a');
  });

  it('accepts a warned target when the owner confirms and records the health detail', async () => {
    const cookie = await devCookie();
    await createLink(cookie, 'acme-demo', 'https://example.com/a');
    healthResult = { status: 'warn', detail: 'target returned 404' };

    const response = await repoint(cookie, 'acme-demo', {
      targetUrl: 'https://example.com/b',
      confirmWarning: true,
    });
    expect(response.statusCode).toBe(200);
    expect((response.json() as { activeTarget: { health: string } }).activeTarget.health).toBe('warn');

    const targets = targetRows('acme-demo');
    expect(targets[1]?.healthStatus).toBe('warn');
    expect(targets[1]?.healthDetail).toBe('target returned 404');

    const events = eventRows(linkRow('acme-demo').id);
    expect(events).toHaveLength(1);
    expect(events[0]).toMatchObject({
      type: 'target_repointed',
      payload: {
        oldTargetId: targets[0]?.id,
        newTargetId: targets[1]?.id,
        oldVersion: 1,
        newVersion: 2,
        health: { status: 'warn', detail: 'target returned 404' },
      },
    });
  });

  it('allows three repoints then returns 409 while the link keeps redirecting', async () => {
    const cookie = await devCookie();
    await createLink(cookie, 'acme-demo', 'https://example.com/a');
    for (const targetUrl of ['https://example.com/b', 'https://example.com/c', 'https://example.com/d']) {
      expect((await repoint(cookie, 'acme-demo', { targetUrl })).statusCode).toBe(200);
    }

    const fourth = await repoint(cookie, 'acme-demo', { targetUrl: 'https://example.com/e' });
    expect(fourth.statusCode).toBe(409);
    expect(fourth.json()).toEqual({ error: 'repoint_limit' });
    expect(healthCalls).toHaveLength(3);

    const redirect = await app.inject({ method: 'GET', url: '/acme-demo' });
    expect(redirect.statusCode).toBe(302);
    expect(redirect.headers.location).toBe('https://example.com/d');

    expect(linkRow('acme-demo').repointCount).toBe(3);
    expect(targetRows('acme-demo')).toHaveLength(4);
    expect(eventRows(linkRow('acme-demo').id)).toHaveLength(3);
  });

  it('repoints a paid plan past the free cap and reports no remaining count', async () => {
    const cookie = userCookie('u-pro', 'pro-user', 'pro');
    await createLink(cookie, 'pro-demo', 'https://example.com/a');

    for (const targetUrl of [
      'https://example.com/b',
      'https://example.com/c',
      'https://example.com/d',
      'https://example.com/e',
    ]) {
      const response = await repoint(cookie, 'pro-demo', { targetUrl });
      expect(response.statusCode).toBe(200);
      expect(response.json()).toMatchObject({ repointsRemaining: null });
    }
    expect(linkRow('pro-demo').repointCount).toBe(4);
  });

  it('continues from the highest version, not the active one', async () => {
    const cookie = await devCookie();
    await createLink(cookie, 'acme-demo', 'https://example.com/a');
    const link = linkRow('acme-demo');
    db.prepare(
      "INSERT INTO link_targets (link_id, version, target_url, created_by) VALUES (?, 5, 'https://example.com/manual', ?)",
    ).run(link.id, 1);

    const response = await repoint(cookie, 'acme-demo', { targetUrl: 'https://example.com/b' });
    expect(response.statusCode).toBe(200);
    expect((response.json() as { activeTarget: { version: number } }).activeTarget.version).toBe(6);
  });

  it('allows repointing back to an older URL', async () => {
    const cookie = await devCookie();
    await createLink(cookie, 'acme-demo', 'https://example.com/a');
    expect((await repoint(cookie, 'acme-demo', { targetUrl: 'https://example.com/b' })).statusCode).toBe(200);

    const response = await repoint(cookie, 'acme-demo', { targetUrl: 'https://example.com/a' });
    expect(response.statusCode).toBe(200);
    expect((response.json() as { activeTarget: { version: number } }).activeTarget.version).toBe(3);
  });

  it('rolls the whole swap back when the event insert fails', async () => {
    const cookie = await devCookie();
    await createLink(cookie, 'acme-demo', 'https://example.com/a');
    const before = linkRow('acme-demo');
    db.exec('DROP TABLE events');

    const response = await repoint(cookie, 'acme-demo', { targetUrl: 'https://example.com/b' });
    expect(response.statusCode).toBe(500);

    const after = linkRow('acme-demo');
    expect(after.activeTargetId).toBe(before.activeTargetId);
    expect(after.repointCount).toBe(0);
    expect(targetRows('acme-demo')).toHaveLength(1);
  });
});
