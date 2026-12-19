import { randomBytes } from 'node:crypto';
import { describe, expect, it } from 'vitest';
import { loadConfig, loadDatabasePath, parseBooleanFlag } from '../../src/config.js';

describe('loadConfig', () => {
  it('applies development defaults for a clean clone', () => {
    const config = loadConfig({ NODE_ENV: 'test' });
    expect(config.port).toBe(3000);
    expect(config.databasePath).toBe('./data/repoint.db');
    expect(config.baseUrl).toBe('http://localhost:3000');
    expect(config.devAuth).toBe(false);
    expect(config.freeRepointLimit).toBe(3);
    expect(config.createRateLimit).toBe(10);
    expect(config.sessionSecret).toMatch(/^[0-9a-f]{64}$/);
    expect(config.ipHashSecret).toMatch(/^[0-9a-f]{64}$/);
  });

  it('honors explicit IP_HASH_SECRET and CREATE_RATE_LIMIT values', () => {
    const ipHashSecret = randomBytes(32).toString('hex');
    const config = loadConfig({ NODE_ENV: 'test', IP_HASH_SECRET: ipHashSecret, CREATE_RATE_LIMIT: '5' });
    expect(config.ipHashSecret).toBe(ipHashSecret);
    expect(config.createRateLimit).toBe(5);
  });

  it('treats an empty IP_HASH_SECRET as unset and rejects a short one', () => {
    expect(loadConfig({ NODE_ENV: 'test', IP_HASH_SECRET: '' }).ipHashSecret).toMatch(/^[0-9a-f]{64}$/);
    expect(() => loadConfig({ NODE_ENV: 'test', IP_HASH_SECRET: 'short' })).toThrow(/IP_HASH_SECRET/);
    expect(() =>
      loadConfig({ NODE_ENV: 'production', SESSION_SECRET: randomBytes(32).toString('hex'), IP_HASH_SECRET: '' }),
    ).toThrow(/IP_HASH_SECRET is required/);
    expect(() => loadConfig({ NODE_ENV: 'test', CREATE_RATE_LIMIT: '0' })).toThrow(/CREATE_RATE_LIMIT/);
  });

  it('keeps the ephemeral session and IP hash secrets stable within a process', () => {
    const first = loadConfig({ NODE_ENV: 'test' });
    const second = loadConfig({ NODE_ENV: 'test' });
    expect(first.sessionSecret).toBe(second.sessionSecret);
    expect(first.ipHashSecret).toBe(second.ipHashSecret);
  });

  it('honors an explicit SESSION_SECRET outside production', () => {
    const secret = randomBytes(32).toString('hex');
    const config = loadConfig({ NODE_ENV: 'development', SESSION_SECRET: secret });
    expect(config.sessionSecret).toBe(secret);
  });

  it('reads PORT into the default BASE_URL and strips trailing slashes', () => {
    const config = loadConfig({ NODE_ENV: 'test', PORT: '4100', BASE_URL: 'https://repoint.example.com///' });
    expect(config.port).toBe(4100);
    expect(config.baseUrl).toBe('https://repoint.example.com');
    expect(loadConfig({ NODE_ENV: 'test', PORT: '4100' }).baseUrl).toBe('http://localhost:4100');
  });

  it('accepts 1/true for DEV_AUTH and rejects other values', () => {
    expect(loadConfig({ NODE_ENV: 'test', DEV_AUTH: '1' }).devAuth).toBe(true);
    expect(loadConfig({ NODE_ENV: 'test', DEV_AUTH: 'true' }).devAuth).toBe(true);
    expect(loadConfig({ NODE_ENV: 'test', DEV_AUTH: '0' }).devAuth).toBe(false);
    expect(() => parseBooleanFlag('yes', 'DEV_AUTH')).toThrow(/DEV_AUTH/);
  });

  it('parses LOADTEST_SKIP_HITS like a boolean flag and rejects other values', () => {
    expect(loadConfig({ NODE_ENV: 'test' }).loadtestSkipHits).toBe(false);
    expect(loadConfig({ NODE_ENV: 'test', LOADTEST_SKIP_HITS: '1' }).loadtestSkipHits).toBe(true);
    expect(loadConfig({ NODE_ENV: 'test', LOADTEST_SKIP_HITS: 'true' }).loadtestSkipHits).toBe(true);
    expect(loadConfig({ NODE_ENV: 'test', LOADTEST_SKIP_HITS: '0' }).loadtestSkipHits).toBe(false);
    expect(() => loadConfig({ NODE_ENV: 'test', LOADTEST_SKIP_HITS: 'yes' })).toThrow(/LOADTEST_SKIP_HITS/);
  });

  it('refuses LOADTEST_SKIP_HITS in production before checking SESSION_SECRET', () => {
    const message = 'LOADTEST_SKIP_HITS is not allowed in production';
    expect(() => loadConfig({ NODE_ENV: 'production', LOADTEST_SKIP_HITS: '1' })).toThrow(message);
    expect(() =>
      loadConfig({
        NODE_ENV: 'production',
        LOADTEST_SKIP_HITS: '1',
        SESSION_SECRET: randomBytes(32).toString('hex'),
      }),
    ).toThrow(message);
  });

  it('requires SESSION_SECRET and IP_HASH_SECRET in production', () => {
    expect(() => loadConfig({ NODE_ENV: 'production' })).toThrow(
      /SESSION_SECRET and IP_HASH_SECRET are required/,
    );
    expect(() => loadConfig({ NODE_ENV: 'production', SESSION_SECRET: '' })).toThrow(
      /SESSION_SECRET and IP_HASH_SECRET are required/,
    );
    const sessionSecret = randomBytes(32).toString('hex');
    const ipHashSecret = randomBytes(32).toString('hex');
    expect(() => loadConfig({ NODE_ENV: 'production', SESSION_SECRET: sessionSecret })).toThrow(
      /IP_HASH_SECRET is required when NODE_ENV=production/,
    );
    expect(() => loadConfig({ NODE_ENV: 'production', IP_HASH_SECRET: ipHashSecret })).toThrow(
      /SESSION_SECRET is required when NODE_ENV=production/,
    );
    const config = loadConfig({
      NODE_ENV: 'production',
      SESSION_SECRET: sessionSecret,
      IP_HASH_SECRET: ipHashSecret,
    });
    expect(config.sessionSecret).toBe(sessionSecret);
    expect(config.ipHashSecret).toBe(ipHashSecret);
  });

  it('treats an empty SESSION_SECRET as unset outside production', () => {
    expect(loadConfig({ NODE_ENV: 'test', SESSION_SECRET: '' }).sessionSecret).toMatch(/^[0-9a-f]{64}$/);
  });

  it('ignores the removed ADMIN_GITHUB_LOGINS setting', () => {
    const withSetting = loadConfig({ NODE_ENV: 'test', ADMIN_GITHUB_LOGINS: 'alice,bob' });
    expect(withSetting).toEqual(loadConfig({ NODE_ENV: 'test' }));
    expect(Object.keys(withSetting)).not.toContain('adminGithubLogins');
  });

  it('parses optional GitHub OAuth credentials', () => {
    const config = loadConfig({
      NODE_ENV: 'test',
      GITHUB_CLIENT_ID: ' client-id ',
      GITHUB_CLIENT_SECRET: 'client-secret',
    });
    expect(config.githubClientId).toBe('client-id');
    expect(config.githubClientSecret).toBe('client-secret');

    const unset = loadConfig({ NODE_ENV: 'test' });
    expect(unset.githubClientId).toBe('');
    expect(unset.githubClientSecret).toBe('');
  });

  it('refuses DEV_AUTH in production before checking SESSION_SECRET', () => {
    const message = 'DEV_AUTH is not allowed in production';
    expect(() => loadConfig({ NODE_ENV: 'production', DEV_AUTH: '1' })).toThrow(message);
    expect(() =>
      loadConfig({ NODE_ENV: 'production', DEV_AUTH: '1', SESSION_SECRET: randomBytes(32).toString('hex') }),
    ).toThrow(message);
    expect(
      loadConfig({
        NODE_ENV: 'production',
        DEV_AUTH: '0',
        SESSION_SECRET: randomBytes(32).toString('hex'),
        IP_HASH_SECRET: randomBytes(32).toString('hex'),
      }).devAuth,
    ).toBe(false);
  });

  it('rejects a non-http BASE_URL', () => {
    expect(() => loadConfig({ NODE_ENV: 'test', BASE_URL: 'ftp://example.com' })).toThrow(/BASE_URL/);
  });

  it('defaults RETENTION_DAYS to 30 and rejects values that are not a positive integer', () => {
    expect(loadConfig({ NODE_ENV: 'test' }).retentionDays).toBe(30);
    expect(loadConfig({ NODE_ENV: 'test', RETENTION_DAYS: '7' }).retentionDays).toBe(7);
    for (const value of ['0', '-1', '1.5', 'abc', '']) {
      expect(() => loadConfig({ NODE_ENV: 'test', RETENTION_DAYS: value }), value).toThrow(
        /invalid RETENTION_DAYS/,
      );
    }
  });
});

describe('loadDatabasePath', () => {
  it('defaults to the development database path', () => {
    expect(loadDatabasePath({})).toBe('./data/repoint.db');
  });

  it('returns an explicit path', () => {
    expect(loadDatabasePath({ DATABASE_PATH: '/data/repoint.db' })).toBe('/data/repoint.db');
  });

  it('rejects an empty path and names the variable', () => {
    expect(() => loadDatabasePath({ DATABASE_PATH: '' })).toThrow(/DATABASE_PATH/);
  });

  it('ignores values that would stop loadConfig, so an incident fix is not blocked', () => {
    const env = { NODE_ENV: 'production', SESSION_SECRET: '', RETENTION_DAYS: '0' };
    expect(() => loadConfig(env)).toThrow();
    expect(loadDatabasePath(env)).toBe('./data/repoint.db');
  });
});
