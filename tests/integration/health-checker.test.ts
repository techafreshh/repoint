import { randomUUID } from 'node:crypto';
import { createServer, type IncomingMessage, type ServerResponse } from 'node:http';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { openDb, type Db } from '../../src/db/client.js';
import { migrate } from '../../src/db/migrate.js';
import { checkTarget } from '../../src/health/checker.js';
import { BROWSER_USER_AGENT, DEFAULT_TIMEOUT_MS } from '../../src/health/http.js';
import { checkAndStoreTarget } from '../../src/health/store.js';
import type { FetchLike } from '../../src/health/types.js';

interface RecordedRequest {
  method: string;
  url: string;
  headers: IncomingMessage['headers'];
}

interface Fixture {
  baseUrl: string;
  requests: RecordedRequest[];
  close(): Promise<void>;
}

type FixtureHandler = (request: IncomingMessage, response: ServerResponse) => void;

async function startFixture(handler: FixtureHandler): Promise<Fixture> {
  const requests: RecordedRequest[] = [];
  const server = createServer((request, response) => {
    request.resume();
    request.on('end', () => {
      requests.push({
        method: request.method ?? 'GET',
        url: request.url ?? '/',
        headers: request.headers,
      });
      handler(request, response);
    });
  });

  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
  const address = server.address();
  if (address === null || typeof address === 'string') throw new Error('expected a TCP address');

  return {
    baseUrl: `http://127.0.0.1:${address.port}`,
    requests,
    close: () =>
      new Promise<void>((resolve, reject) => {
        server.closeAllConnections();
        server.close((error) => (error ? reject(error) : resolve()));
      }),
  };
}

/** Routes a platform hostname to the local fixture, preserving path and query. */
function rewriteFetch(map: Record<string, string>): FetchLike {
  return (input, init) => {
    const url = new URL(input instanceof URL ? input.toString() : input);
    const base = map[url.hostname];
    return fetch(base === undefined ? url : new URL(`${url.pathname}${url.search}`, base), init);
  };
}

function seedTarget(db: Db, targetUrl: string): number {
  const user = db
    .prepare("INSERT INTO users (github_id, login) VALUES ('fixture', 'fixture') RETURNING id")
    .get() as { id: number };
  const link = db
    .prepare('INSERT INTO links (user_id, slug) VALUES (?, ?) RETURNING id')
    .get(user.id, `slug-${randomUUID()}`) as { id: number };
  const target = db
    .prepare('INSERT INTO link_targets (link_id, version, target_url) VALUES (?, 1, ?) RETURNING id')
    .get(link.id, targetUrl) as { id: number };
  db.prepare('UPDATE links SET active_target_id = ? WHERE id = ?').run(target.id, link.id);
  return target.id;
}

const fixtures: Fixture[] = [];
const databases: Db[] = [];

async function fixture(handler: FixtureHandler): Promise<Fixture> {
  const started = await startFixture(handler);
  fixtures.push(started);
  return started;
}

function database(): Db {
  const db = openDb(':memory:');
  migrate(db);
  databases.push(db);
  return db;
}

afterEach(async () => {
  await Promise.all(fixtures.splice(0).map((item) => item.close()));
  for (const db of databases.splice(0)) db.close();
});

describe('checkTarget', () => {
  it('probes with a browser-like user agent and no cookies', async () => {
    const server = await fixture((_request, response) => {
      response.writeHead(200, { 'content-type': 'text/html' });
      response.end('<html>ok</html>');
    });

    const result = await checkTarget(`${server.baseUrl}/page`, { allowPrivateTargets: true });

    expect(result).toEqual({ status: 'ok', detail: 'reachable' });
    expect(BROWSER_USER_AGENT).toContain('Mozilla/5.0');
    expect(BROWSER_USER_AGENT.toLowerCase()).not.toContain('bot');
    const [request] = server.requests;
    expect(request?.headers['user-agent']).toBe(BROWSER_USER_AGENT);
    expect(request?.headers.cookie).toBeUndefined();
  });

  it('stores an ok result with a detail and a checked timestamp', async () => {
    const server = await fixture((_request, response) => {
      response.writeHead(200);
      response.end('ok');
    });
    const db = database();
    const targetId = seedTarget(db, `${server.baseUrl}/ok`);

    const stored = await checkAndStoreTarget(db, targetId, { allowPrivateTargets: true });

    expect(stored).toMatchObject({ targetId, status: 'ok', detail: 'reachable' });
    const row = db
      .prepare(
        'SELECT health_status AS status, health_detail AS detail, health_checked_at AS checkedAt FROM link_targets WHERE id = ?',
      )
      .get(targetId);
    expect(row).toMatchObject({ status: 'ok', detail: 'reachable' });
    expect((row as { checkedAt: string | null }).checkedAt).not.toBeNull();
  });

  it('falls back to a ranged GET when HEAD is rejected', async () => {
    const server = await fixture((request, response) => {
      if (request.method === 'HEAD') {
        response.writeHead(405);
        response.end();
        return;
      }
      response.writeHead(206, { 'content-type': 'text/html' });
      response.end('<html>partial</html>');
    });

    const result = await checkTarget(`${server.baseUrl}/no-head`, { allowPrivateTargets: true });

    expect(result).toEqual({ status: 'ok', detail: 'reachable' });
    const get = server.requests.find((request) => request.method === 'GET');
    expect(get?.headers.range).toBe('bytes=0-1023');
  });

  it('accepts a HEAD redirect to a non-login host', async () => {
    const server = await fixture((_request, response) => {
      response.writeHead(302, { location: '/landing' });
      response.end();
    });

    const result = await checkTarget(`${server.baseUrl}/moved`, { allowPrivateTargets: true });

    expect(result.status).toBe('ok');
    expect(result.detail).toContain('redirects to');
  });

  it('warns when a HEAD redirect lands on a login host', async () => {
    const server = await fixture((_request, response) => {
      response.writeHead(302, { location: 'https://accounts.google.com/signin' });
      response.end();
    });

    const result = await checkTarget(`${server.baseUrl}/walled`, { allowPrivateTargets: true });

    expect(result).toEqual({ status: 'warn', detail: 'login required (accounts.google.com)' });
  });

  it('warns with a timeout detail when the target is too slow', async () => {
    const server = await fixture((_request, response) => {
      setTimeout(() => {
        if (!response.destroyed) response.end('late');
      }, 300);
    });

    const result = await checkTarget(`${server.baseUrl}/slow`, {
      timeoutMs: 25,
      allowPrivateTargets: true,
    });

    expect(['warn', 'error']).toContain(result.status);
    expect(result.detail).toMatch(/timeout/);
    expect(DEFAULT_TIMEOUT_MS).toBe(10_000);
  });

  it('rejects invalid and non-http(s) URLs', async () => {
    await expect(checkTarget('not a url')).resolves.toEqual({
      status: 'error',
      detail: 'invalid url',
    });
    await expect(checkTarget('ftp://example.com/file')).resolves.toEqual({
      status: 'error',
      detail: 'unsupported protocol',
    });
  });

  it('cancels an in-flight probe when the caller aborts', async () => {
    const server = await fixture((_request, _response) => {
      // Never answer: only the caller's abort can end this probe.
    });
    const controller = new AbortController();

    const pending = checkTarget(`${server.baseUrl}/hang`, {
      allowPrivateTargets: true,
      signal: controller.signal,
    });
    await vi.waitFor(() => expect(server.requests).toHaveLength(1));

    const started = Date.now();
    controller.abort();
    await expect(pending).resolves.toEqual({ status: 'warn', detail: 'check aborted' });
    expect(Date.now() - started).toBeLessThan(2_000);
    // The aborted HEAD must not fall back to the ranged GET.
    expect(server.requests).toHaveLength(1);
  });
});

describe('checkTarget platforms', () => {
  it('maps YouTube oEmbed statuses and requests the oEmbed endpoint', async () => {
    let status = 200;
    const server = await fixture((_request, response) => {
      response.writeHead(status, { 'content-type': 'application/json' });
      response.end('{}');
    });
    const fetchImpl = rewriteFetch({ 'www.youtube.com': server.baseUrl });
    const url = 'https://www.youtube.com/watch?v=abc123';

    await expect(checkTarget(url, { fetchImpl, allowPrivateTargets: true })).resolves.toEqual({
      status: 'ok',
      detail: 'video reachable',
    });
    const first = server.requests.at(-1);
    expect(first?.url).toContain('/oembed');
    expect(first?.url).toContain('format=json');
    expect(first?.url).toContain(`url=${encodeURIComponent(url)}`);

    status = 401;
    await expect(checkTarget(url, { fetchImpl, allowPrivateTargets: true })).resolves.toEqual({
      status: 'warn',
      detail: 'private',
    });

    status = 403;
    await expect(checkTarget(url, { fetchImpl, allowPrivateTargets: true })).resolves.toEqual({
      status: 'warn',
      detail: 'private',
    });

    status = 404;
    await expect(checkTarget(url, { fetchImpl, allowPrivateTargets: true })).resolves.toEqual({
      status: 'error',
      detail: 'deleted',
    });
  });

  it('treats a Drive redirect to accounts.google.com as restricted without requesting it', async () => {
    const server = await fixture((_request, response) => {
      response.writeHead(302, { location: 'https://accounts.google.com/ServiceLogin' });
      response.end();
    });
    const fetchImpl = rewriteFetch({ 'drive.google.com': server.baseUrl });

    const result = await checkTarget('https://drive.google.com/file/d/abc/view', {
      fetchImpl,
      allowPrivateTargets: true,
    });

    expect(result).toEqual({ status: 'warn', detail: 'restricted' });
    expect(server.requests).toHaveLength(1);
  });

  it('maps Drive statuses', async () => {
    let status = 200;
    const server = await fixture((_request, response) => {
      response.writeHead(status);
      response.end();
    });
    const fetchImpl = rewriteFetch({ 'drive.google.com': server.baseUrl });
    const url = 'https://drive.google.com/file/d/abc/view';

    await expect(checkTarget(url, { fetchImpl, allowPrivateTargets: true })).resolves.toEqual({
      status: 'ok',
      detail: 'file reachable',
    });

    status = 403;
    await expect(checkTarget(url, { fetchImpl, allowPrivateTargets: true })).resolves.toEqual({
      status: 'warn',
      detail: 'access denied',
    });

    status = 404;
    await expect(checkTarget(url, { fetchImpl, allowPrivateTargets: true })).resolves.toEqual({
      status: 'error',
      detail: 'deleted',
    });
  });

  it('maps Loom statuses', async () => {
    let status = 200;
    const server = await fixture((_request, response) => {
      response.writeHead(status);
      response.end();
    });
    const fetchImpl = rewriteFetch({ 'www.loom.com': server.baseUrl });
    const url = 'https://www.loom.com/share/abc';

    await expect(checkTarget(url, { fetchImpl, allowPrivateTargets: true })).resolves.toEqual({
      status: 'ok',
      detail: 'video reachable',
    });

    status = 403;
    await expect(checkTarget(url, { fetchImpl, allowPrivateTargets: true })).resolves.toEqual({
      status: 'warn',
      detail: 'private',
    });

    status = 404;
    await expect(checkTarget(url, { fetchImpl, allowPrivateTargets: true })).resolves.toEqual({
      status: 'error',
      detail: 'deleted',
    });
  });
});
