import type { LookupOptions } from 'node:dns';
import { describe, expect, it, vi } from 'vitest';
import {
  assertPublicUrl,
  BlockedTargetError,
  createGuardedLookup,
  isBlockedAddress,
  type ResolveHost,
} from '../../src/security/ssrf.js';

describe('isBlockedAddress', () => {
  it.each([
    ['127.0.0.1'],
    ['10.1.2.3'],
    ['172.16.0.1'],
    ['192.168.1.1'],
    ['169.254.169.254'],
    ['100.64.0.1'],
    ['0.0.0.0'],
    ['224.0.0.1'],
    ['255.255.255.255'],
    ['::'],
    ['::1'],
    ['fe80::1'],
    ['fc00::1'],
    ['ff02::1'],
    ['::ffff:127.0.0.1'],
    ['64:ff9b::7f00:1'],
    ['2002:7f00:1::'],
  ])('blocks %s', (address) => {
    expect(isBlockedAddress(address)).toBe(true);
  });

  it.each([['8.8.8.8'], ['1.1.1.1'], ['93.184.216.34'], ['2606:4700::1111'], ['::ffff:8.8.8.8']])(
    'allows %s',
    (address) => {
      expect(isBlockedAddress(address)).toBe(false);
    },
  );

  it('fails closed when the value is not an address', () => {
    expect(isBlockedAddress('example.com')).toBe(true);
  });
});

describe('assertPublicUrl', () => {
  it('rejects a non-http(s) URL', async () => {
    await expect(assertPublicUrl(new URL('ftp://example.com/file'))).rejects.toMatchObject({
      code: 'ERR_BLOCKED_TARGET',
      reason: 'unsupported-protocol',
    });
  });

  it.each([
    'http://127.0.0.1:9/secret',
    'http://10.0.0.5/',
    'http://169.254.169.254/latest/meta-data/',
    'http://[::1]:9/',
    'http://[::ffff:127.0.0.1]/',
    'http://2130706433/',
  ])('rejects the private literal %s without resolving', async (target) => {
    const resolve = vi.fn<ResolveHost>();
    await expect(assertPublicUrl(new URL(target), { resolve })).rejects.toBeInstanceOf(
      BlockedTargetError,
    );
    expect(resolve).not.toHaveBeenCalled();
  });

  it('blocks when any resolved address is private', async () => {
    const resolve: ResolveHost = async () => [
      { address: '93.184.216.34', family: 4 },
      { address: '127.0.0.1', family: 4 },
    ];
    await expect(assertPublicUrl(new URL('http://mixed.example/'), { resolve })).rejects.toMatchObject(
      { reason: 'private-address' },
    );
  });

  it('allows a host that resolves only to public addresses', async () => {
    const resolve: ResolveHost = async () => [{ address: '2606:4700::1111', family: 6 }];
    await expect(
      assertPublicUrl(new URL('https://public.example/'), { resolve }),
    ).resolves.toBeUndefined();
  });

  it('fails closed when the resolver rejects', async () => {
    const resolve: ResolveHost = async () => {
      throw new Error('ENOTFOUND');
    };
    await expect(assertPublicUrl(new URL('https://gone.example/'), { resolve })).rejects.toMatchObject(
      { reason: 'unresolved' },
    );
  });

  it('fails closed when the resolver returns nothing', async () => {
    const resolve: ResolveHost = async () => [];
    await expect(assertPublicUrl(new URL('https://empty.example/'), { resolve })).rejects.toMatchObject(
      { reason: 'unresolved' },
    );
  });

  it('does not resolve when private targets are explicitly allowed', async () => {
    const resolve = vi.fn<ResolveHost>();
    await expect(
      assertPublicUrl(new URL('http://127.0.0.1:3000/'), { allowPrivateTargets: true, resolve }),
    ).resolves.toBeUndefined();
    expect(resolve).not.toHaveBeenCalled();
  });

  it('never puts the address in the error message', async () => {
    const error = await assertPublicUrl(new URL('http://10.0.0.5/')).catch((caught: unknown) => caught);
    expect(error).toBeInstanceOf(BlockedTargetError);
    expect(String((error as Error).message)).toBe('blocked: non-public address');
    expect(String((error as Error).message)).not.toContain('10.0.0.5');
  });
});

interface LookupOutcome {
  address: string | { address: string; family: number }[];
  family?: number;
}

function runLookup(
  lookupFn: ReturnType<typeof createGuardedLookup>,
  hostname: string,
  options: LookupOptions,
): Promise<LookupOutcome> {
  return new Promise((resolve, reject) => {
    lookupFn(hostname, options, (error, address, family) => {
      if (error) reject(error);
      else resolve({ address, family });
    });
  });
}

describe('createGuardedLookup', () => {
  it('returns every address when Node asks for all', async () => {
    const addresses = [
      { address: '93.184.216.34', family: 4 },
      { address: '2606:4700::1111', family: 6 },
    ];
    const resolve: ResolveHost = async () => addresses;

    await expect(
      runLookup(createGuardedLookup({ resolve }), 'public.example', { all: true }),
    ).resolves.toEqual({ address: addresses });
  });

  it('returns one address and its family when Node asks for one', async () => {
    const resolve: ResolveHost = async () => [{ address: '93.184.216.34', family: 4 }];

    await expect(
      runLookup(createGuardedLookup({ resolve }), 'public.example', {}),
    ).resolves.toEqual({ address: '93.184.216.34', family: 4 });
  });

  it('rejects a host that resolves to a private address', async () => {
    const resolve: ResolveHost = async () => [{ address: '10.0.0.5', family: 4 }];

    await expect(runLookup(createGuardedLookup({ resolve }), 'internal.example', {})).rejects.toMatchObject(
      { code: 'ERR_BLOCKED_TARGET', reason: 'private-address' },
    );
  });

  it('filters by the requested family before judging', async () => {
    const resolve: ResolveHost = async () => [
      { address: '93.184.216.34', family: 4 },
      { address: 'fd00::1', family: 6 },
    ];

    await expect(
      runLookup(createGuardedLookup({ resolve }), 'mixed.example', { family: 4 }),
    ).resolves.toEqual({ address: '93.184.216.34', family: 4 });
  });

  it('fails closed when the family filter leaves nothing', async () => {
    const resolve: ResolveHost = async () => [{ address: '93.184.216.34', family: 4 }];

    await expect(
      runLookup(createGuardedLookup({ resolve }), 'v4.example', { family: 6 }),
    ).rejects.toMatchObject({ reason: 'unresolved' });
  });

  it('allows private addresses for explicit test fixtures', async () => {
    const resolve: ResolveHost = async () => [{ address: '127.0.0.1', family: 4 }];

    await expect(
      runLookup(createGuardedLookup({ allowPrivateTargets: true, resolve }), 'localhost', {}),
    ).resolves.toEqual({ address: '127.0.0.1', family: 4 });
  });
});
