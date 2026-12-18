import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';

function read(path: string): string {
  return readFileSync(new URL(`../../${path}`, import.meta.url), 'utf8');
}

const REPO_ROOT = fileURLToPath(new URL('../../', import.meta.url));

const composeFile = read('docker-compose.yml');
const caddyfile = read('Caddyfile');
const envExample = read('.env.example');
const dockerfile = read('Dockerfile');
const README = read('README.md');
const AGENTS = read('AGENTS.md');

interface ComposePort {
  target: number;
  published?: string;
  protocol: string;
}

interface ComposeVolumeMount {
  type: string;
  source?: string;
  target: string;
}

interface ComposeService {
  ports?: ComposePort[];
  volumes?: ComposeVolumeMount[];
  restart?: string;
  healthcheck?: { test: string[] };
}

interface ComposeConfig {
  services: Record<string, ComposeService | undefined>;
  volumes: Record<string, unknown>;
}

function composeAvailable(): boolean {
  try {
    execFileSync('docker', ['compose', 'version'], { stdio: 'ignore' });
    return true;
  } catch {
    return false;
  }
}

// --env-file /dev/null ignores any developer .env so the defaults are what is checked.
function composeConfig(): ComposeConfig {
  const output = execFileSync('docker', ['compose', '--env-file', '/dev/null', 'config', '--format', 'json'], {
    cwd: REPO_ROOT,
    encoding: 'utf8',
  });
  return JSON.parse(output) as ComposeConfig;
}

const hasCompose = composeAvailable();

describe('docker compose stack', () => {
  it.skipIf(!hasCompose)('parses without a .env file', { timeout: 30_000 }, () => {
    expect(() =>
      execFileSync('docker', ['compose', '--env-file', '/dev/null', 'config', '--quiet'], {
        cwd: REPO_ROOT,
        stdio: 'ignore',
      }),
    ).not.toThrow();
  });

  it.skipIf(!hasCompose)('publishes only Caddy on 80 and 443', { timeout: 30_000 }, () => {
    const config = composeConfig();
    expect(config.services.app?.ports ?? []).toEqual([]);
    expect(config.services.caddy?.ports?.map((port) => port.published)).toEqual(['80', '443']);
  });

  it.skipIf(!hasCompose)('declares the persistent volumes and mounts app_data at /data', { timeout: 30_000 }, () => {
    const config = composeConfig();
    expect(Object.keys(config.volumes).sort()).toEqual(['app_data', 'caddy_config', 'caddy_data']);
    expect(config.services.app?.volumes).toContainEqual(
      expect.objectContaining({ type: 'volume', source: 'app_data', target: '/data' }),
    );
    expect(config.services.caddy?.volumes?.map((mount) => mount.source)).toEqual(
      expect.arrayContaining(['caddy_data', 'caddy_config']),
    );
  });

  it.skipIf(!hasCompose)('restarts both services and probes /healthz for a 200', { timeout: 30_000 }, () => {
    const config = composeConfig();
    expect(config.services.app?.restart).toBe('unless-stopped');
    expect(config.services.caddy?.restart).toBe('unless-stopped');
    const healthcheck = (config.services.app?.healthcheck?.test ?? []).join(' ');
    expect(healthcheck).toContain('/healthz');
    expect(healthcheck).toContain('status === 200');
  });
});

describe('compose file contract', () => {
  it('requires no interpolation that would break `docker compose config` without a .env', () => {
    expect(composeFile).not.toMatch(/\$\{[^}]*:\?/);
  });

  it('mounts app_data at /data', () => {
    expect(composeFile).toContain('app_data:/data');
  });
});

describe('Caddyfile', () => {
  it('serves the production host and proxies to the app', () => {
    expect(caddyfile).toContain('repoint.techa.pro');
    expect(caddyfile).toContain('reverse_proxy app:3000');
  });

  it('keeps access logs off so visitor addresses are never written', () => {
    const activeLines = caddyfile.split('\n').filter((line) => !line.trim().startsWith('#'));
    expect(activeLines.some((line) => /^\s*log\b/.test(line))).toBe(false);
  });
});

describe('.env.example', () => {
  // The PRD config table (section 9.2).
  const PRD_VARIABLES = [
    'BASE_URL',
    'PORT',
    'DATABASE_PATH',
    'GITHUB_CLIENT_ID',
    'GITHUB_CLIENT_SECRET',
    'SESSION_SECRET',
    'IP_HASH_SECRET',
    'RETENTION_DAYS',
    'FREE_LINK_LIMIT',
    'FREE_REPOINT_LIMIT',
    'TRUST_PROXY',
    'DEV_AUTH',
    'ADMIN_GITHUB_LOGINS',
  ];

  function entries(): [string, string][] {
    return envExample
      .split('\n')
      .filter((line) => /^[A-Z0-9_]+=/.test(line))
      .map((line) => {
        const separator = line.indexOf('=');
        return [line.slice(0, separator), line.slice(separator + 1)];
      });
  }

  it('declares every PRD variable', () => {
    const names = entries().map(([name]) => name);
    for (const name of PRD_VARIABLES) expect(names, name).toContain(name);
  });

  it('holds placeholders, never a real token or private key', () => {
    for (const [name, value] of entries()) {
      expect(value, name).not.toMatch(/^(ghp_|gho_|github_pat_|sk-|-----BEGIN)/);
      expect(value, name).not.toMatch(/^[0-9a-f]{40,}$/i);
      expect(value.length, name).toBeLessThan(64);
    }
  });
});

describe('Dockerfile', () => {
  it('is multi-stage and runs unprivileged on port 3000', () => {
    expect(dockerfile.match(/^FROM /gm)?.length ?? 0).toBeGreaterThanOrEqual(2);
    expect(dockerfile).toMatch(/^USER node$/m);
    expect(dockerfile).toMatch(/^EXPOSE 3000$/m);
    expect(dockerfile).toMatch(/^CMD \["node", "dist\/server\.js"\]$/m);
  });
});

/**
 * Backticked ALL_CAPS names in a markdown section. `NAME=value` mentions are
 * examples (`NODE_ENV=production`, `DEV_AUTH=1`), not list entries.
 */
function envNamesInSection(markdown: string, heading: string): string[] {
  const headingMatch = new RegExp(`^## ${heading}$`, 'm').exec(markdown);
  if (headingMatch === null) throw new Error(`missing "## ${heading}" section`);
  const rest = markdown.slice(headingMatch.index + headingMatch[0].length);
  const end = rest.search(/^## /m);
  const section = end === -1 ? rest : rest.slice(0, end);
  const names = [...section.matchAll(/`([A-Z][A-Z0-9_]+)`(?!\s*=)/g)]
    .map((match) => match[1])
    .filter((name): name is string => name !== undefined);
  return [...new Set(names)].sort();
}

describe('environment documentation', () => {
  it('AGENTS.md names every environment variable README documents', () => {
    expect(envNamesInSection(AGENTS, 'Environment and secrets')).toEqual(
      envNamesInSection(README, 'Environment'),
    );
  });
});
