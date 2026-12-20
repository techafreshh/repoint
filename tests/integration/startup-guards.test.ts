import { spawnSync } from 'node:child_process';
import { randomBytes } from 'node:crypto';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';

const REPO_ROOT = fileURLToPath(new URL('../../', import.meta.url));
const SERVER_ENTRY = join(REPO_ROOT, 'src/server.ts');
// Absolute so the spawned process resolves tsx without relying on cwd.
const TSX_IMPORT = import.meta.resolve('tsx');

/**
 * Boots the real server in an isolated directory. The temp cwd keeps a
 * developer/deployment .env from filling the variables a guard test expects to
 * be missing, and BASE_URL is dropped because Vitest injects Vite's base ("/")
 * into process.env, which is not a server origin.
 */
function startServer(env: Record<string, string | undefined>) {
  const merged: NodeJS.ProcessEnv = { ...process.env, ...env };
  delete merged.BASE_URL;
  for (const key of Object.keys(merged)) if (merged[key] === undefined) delete merged[key];
  const cwd = mkdtempSync(join(tmpdir(), 'repoint-guards-'));
  try {
    return spawnSync(process.execPath, ['--import', TSX_IMPORT, SERVER_ENTRY], {
      cwd,
      env: merged,
      encoding: 'utf8',
      timeout: 20_000,
    });
  } finally {
    rmSync(cwd, { recursive: true, force: true });
  }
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
