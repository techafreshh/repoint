import { spawnSync } from 'node:child_process';
import { randomBytes } from 'node:crypto';
import { describe, expect, it } from 'vitest';

function startServer(env: Record<string, string | undefined>) {
  const merged: NodeJS.ProcessEnv = { ...process.env, ...env };
  for (const key of Object.keys(merged)) if (merged[key] === undefined) delete merged[key];
  return spawnSync(process.execPath, ['--import', 'tsx', 'src/server.ts'], {
    cwd: process.cwd(),
    env: merged,
    encoding: 'utf8',
    timeout: 20_000,
  });
}

describe('startup guards', () => {
  it('exits non-zero and logs the reason when DEV_AUTH is enabled in production', () => {
    const result = startServer({
      NODE_ENV: 'production',
      DEV_AUTH: '1',
      SESSION_SECRET: randomBytes(32).toString('hex'),
    });
    expect(result.status).not.toBe(0);
    expect(result.stderr).toContain('DEV_AUTH is not allowed in production');
  });

  it('reports DEV_AUTH before SESSION_SECRET when both are wrong', () => {
    const result = startServer({ NODE_ENV: 'production', DEV_AUTH: '1', SESSION_SECRET: undefined });
    expect(result.status).not.toBe(0);
    expect(result.stderr).toContain('DEV_AUTH is not allowed in production');
    expect(result.stderr).not.toContain('SESSION_SECRET');
  });

  it('exits non-zero when LOADTEST_SKIP_HITS is enabled in production', () => {
    const result = startServer({
      NODE_ENV: 'production',
      DEV_AUTH: '0',
      LOADTEST_SKIP_HITS: '1',
      SESSION_SECRET: randomBytes(32).toString('hex'),
    });
    expect(result.status).not.toBe(0);
    expect(result.stderr).toContain('LOADTEST_SKIP_HITS is not allowed in production');
  });

  it('reports LOADTEST_SKIP_HITS before SESSION_SECRET when both are wrong', () => {
    const result = startServer({
      NODE_ENV: 'production',
      DEV_AUTH: '0',
      LOADTEST_SKIP_HITS: '1',
      SESSION_SECRET: undefined,
    });
    expect(result.status).not.toBe(0);
    expect(result.stderr).toContain('LOADTEST_SKIP_HITS is not allowed in production');
    expect(result.stderr).not.toContain('SESSION_SECRET');
  });

  it('still requires SESSION_SECRET in production without DEV_AUTH', () => {
    const result = startServer({ NODE_ENV: 'production', DEV_AUTH: '0', SESSION_SECRET: undefined });
    expect(result.status).not.toBe(0);
    expect(result.stderr).toContain('SESSION_SECRET');
  });

  it('refuses to boot in production without IP_HASH_SECRET', () => {
    const result = startServer({
      NODE_ENV: 'production',
      DEV_AUTH: '0',
      SESSION_SECRET: randomBytes(32).toString('hex'),
      IP_HASH_SECRET: undefined,
    });
    expect(result.status).not.toBe(0);
    expect(result.stderr).toContain('IP_HASH_SECRET is required when NODE_ENV=production');
  });

  it('names every missing production secret in one message', () => {
    const result = startServer({
      NODE_ENV: 'production',
      DEV_AUTH: '0',
      SESSION_SECRET: undefined,
      IP_HASH_SECRET: undefined,
    });
    expect(result.status).not.toBe(0);
    expect(result.stderr).toContain('SESSION_SECRET and IP_HASH_SECRET are required when NODE_ENV=production');
  });

  it('refuses to boot with RETENTION_DAYS=0 instead of deleting every hit', () => {
    const result = startServer({ NODE_ENV: 'test', RETENTION_DAYS: '0' });
    expect(result.status).not.toBe(0);
    expect(result.stderr).toContain('invalid RETENTION_DAYS');
  });
});
