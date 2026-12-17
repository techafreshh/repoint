import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

// 22.23.4 is the first 22.x release with the October 2026 security fixes
// (Brotli decoder RCE and the TLS hostname verification bypasses).
const NODE_SECURITY_FLOOR: [number, number, number] = [22, 23, 4];

function nodeImageTags(): string[] {
  const dockerfile = readFileSync(new URL('../../Dockerfile', import.meta.url), 'utf8');
  return dockerfile
    .split('\n')
    .map((line) => /^FROM\s+node:(\S+)/.exec(line)?.[1])
    .filter((tag): tag is string => tag !== undefined);
}

function versionOf(tag: string): [number, number, number] {
  const match = /^(\d+)\.(\d+)\.(\d+)-/.exec(tag);
  if (!match) throw new Error(`unexpected node image tag: ${tag}`);
  return [Number(match[1]), Number(match[2]), Number(match[3])];
}

function atLeast(version: [number, number, number], floor: [number, number, number]): boolean {
  const [major, minor, patch] = version;
  const [floorMajor, floorMinor, floorPatch] = floor;
  if (major !== floorMajor) return major > floorMajor;
  if (minor !== floorMinor) return minor > floorMinor;
  return patch >= floorPatch;
}

describe('Dockerfile Node.js base images', () => {
  it('pins every node stage to an exact patch version', () => {
    const tags = nodeImageTags();
    expect(tags.length).toBeGreaterThan(0);
    for (const tag of tags) expect(tag).toMatch(/^\d+\.\d+\.\d+-bookworm-slim$/);
  });

  it('stays at or above the October 2026 security floor', () => {
    for (const tag of nodeImageTags()) {
      expect(atLeast(versionOf(tag), NODE_SECURITY_FLOOR)).toBe(true);
    }
  });
});
