import { describe, expect, it, vi } from 'vitest';
import { checkTarget } from '../../src/health/checker.js';

const BLOCKED = { status: 'error', detail: 'blocked: non-public address' };

describe('checkTarget outbound address policy', () => {
  it.each([
    'http://127.0.0.1:9/secret',
    'http://10.0.0.5/',
    'http://169.254.169.254/latest/meta-data/',
    'http://[::1]:9/',
    'http://[::ffff:127.0.0.1]/',
  ])('never fetches the private target %s', async (target) => {
    const fetchImpl = vi.fn(async () => new Response(null, { status: 200 }));

    await expect(checkTarget(target, { fetchImpl })).resolves.toEqual(BLOCKED);
    expect(fetchImpl).not.toHaveBeenCalled();
  });

  it('blocks a redirect pivot to a metadata host after the public hop', async () => {
    const fetchImpl = vi.fn(
      async (_input: string | URL, _init?: RequestInit) =>
        new Response(null, {
          status: 302,
          headers: { location: 'http://169.254.169.254/latest/meta-data/' },
        }),
    );

    await expect(checkTarget('http://8.8.8.8/start', { fetchImpl })).resolves.toEqual(BLOCKED);
    expect(fetchImpl).toHaveBeenCalledTimes(1);
    expect(String(fetchImpl.mock.calls[0]?.[0])).toBe('http://8.8.8.8/start');
  });

  it('rejects a non-http(s) redirect hop before fetching it', async () => {
    const fetchImpl = vi.fn(
      async (_input: string | URL, _init?: RequestInit) =>
        new Response(null, { status: 302, headers: { location: 'file:///etc/passwd' } }),
    );

    await expect(checkTarget('http://8.8.8.8/start', { fetchImpl })).resolves.toEqual({
      status: 'error',
      detail: 'blocked: unsupported protocol',
    });
    expect(fetchImpl).toHaveBeenCalledTimes(1);
  });

  it('still probes a public target', async () => {
    const fetchImpl = vi.fn(async () => new Response('ok', { status: 200 }));

    await expect(checkTarget('http://8.8.8.8/', { fetchImpl })).resolves.toEqual({
      status: 'ok',
      detail: 'reachable',
    });
    expect(fetchImpl).toHaveBeenCalledTimes(1);
  });
});
