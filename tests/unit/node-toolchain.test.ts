import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

// 22.23.4 is the first 22.x release with the October 2026 security fixes
// (Brotli decoder RCE and the TLS hostname verification bypasses).
const NODE_SECURITY_FLOOR: [number, number, number] = [22, 23, 4];

// Both Node stages must name an exact patch of the slim Debian bookworm image;
// a floating tag would silently move on the next build.
const PINNED_NODE_TAG = /^\d+\.\d+\.\d+-bookworm-slim$/;

function read(path: string): string {
  return readFileSync(new URL(`../../${path}`, import.meta.url), 'utf8');
}

const DOCKERFILE = read('Dockerfile');
const MANIFEST = JSON.parse(read('package.json')) as { engines?: { node?: string } };
const LOCKFILE = JSON.parse(read('package-lock.json')) as {
  packages?: Record<string, { engines?: { node?: string } }>;
};
const NVMRC = read('.nvmrc').trim();
const README = read('README.md');
const AGENTS = read('AGENTS.md');

interface ImageReference {
  repository: string;
  tag?: string;
  digest?: string;
}

interface Stage {
  target: string;
  name?: string;
  // undefined when the target names an earlier stage instead of an image.
  image?: ImageReference;
}

// Docker joins `\`-continued lines before reading the instruction and ignores
// comments and blank lines, so the parser has to do the same.
function logicalLines(dockerfile: string): string[] {
  const lines: string[] = [];
  let pending = '';
  for (const raw of dockerfile.split('\n')) {
    const line = raw.trimEnd();
    if (line === '' || /^\s*#/.test(line)) continue;
    if (line.endsWith('\\')) {
      pending += `${line.slice(0, -1).trimEnd()} `;
      continue;
    }
    lines.push(`${pending}${line}`.trim());
    pending = '';
  }
  if (pending !== '') lines.push(pending.trim());
  return lines;
}

function imageReference(target: string): ImageReference {
  const at = target.indexOf('@');
  const digest = at === -1 ? undefined : target.slice(at + 1);
  const nameAndTag = at === -1 ? target : target.slice(0, at);
  // A colon before the last slash belongs to a registry port, not a tag.
  const colon = nameAndTag.lastIndexOf(':');
  const hasTag = colon > nameAndTag.lastIndexOf('/');
  const repository = (hasTag ? nameAndTag.slice(0, colon) : nameAndTag).split('/').pop() ?? '';
  const tag = hasTag ? nameAndTag.slice(colon + 1) : undefined;
  return {
    repository,
    ...(tag === undefined ? {} : { tag }),
    ...(digest === undefined ? {} : { digest }),
  };
}

function parseStages(dockerfile: string): Stage[] {
  const stages: Stage[] = [];
  const declared = new Set<string>();
  for (const line of logicalLines(dockerfile)) {
    const match = /^\s*([A-Za-z]+)\s+(.*)$/.exec(line);
    if (match === null || match[1]?.toLowerCase() !== 'from') continue;
    // Build flags such as --platform=... come before the base image.
    const tokens = (match[2] ?? '').split(/\s+/).filter((token) => !token.startsWith('--'));
    const target = tokens[0];
    if (target === undefined) continue;
    const asIndex = tokens.findIndex((token) => token.toLowerCase() === 'as');
    const name = asIndex === -1 ? undefined : tokens[asIndex + 1];
    const stage: Stage = { target };
    if (name !== undefined) stage.name = name;
    // Stage names shadow images: `FROM node` after `AS node` is a stage copy.
    if (!declared.has(target.toLowerCase())) stage.image = imageReference(target);
    stages.push(stage);
    if (name !== undefined) declared.add(name.toLowerCase());
  }
  return stages;
}

function stageLabel(stage: Stage): string {
  return stage.name === undefined ? `FROM ${stage.target}` : `${stage.name} (FROM ${stage.target})`;
}

// Accepts a bare pin (`22.24.0`, `v22.24.0`) as well as an image tag
// (`22.24.0-bookworm-slim`) so one parser reads every declaration.
function parseVersion(value: string): [number, number, number] | null {
  const match = /^v?(\d+)\.(\d+)\.(\d+)(?:[-+].*)?$/.exec(value);
  if (match === null) return null;
  const [, major = '', minor = '', patch = ''] = match;
  return [Number(major), Number(minor), Number(patch)];
}

function atLeast(version: [number, number, number], floor: [number, number, number]): boolean {
  const [major, minor, patch] = version;
  const [floorMajor, floorMinor, floorPatch] = floor;
  if (major !== floorMajor) return major > floorMajor;
  if (minor !== floorMinor) return minor > floorMinor;
  return patch >= floorPatch;
}

// A range is auditable only when it has one concrete lower bound. npm also
// accepts `>=22`, `22.x`, `lts/*` and `||` unions, which name no patch.
const LOWER_BOUNDED_RANGE = /^(?:>=|\^|~)?(\d+)\.(\d+)\.(\d+)(?: <\S+)?$/;

function minimumOfRange(range: string): [number, number, number] | null {
  if (range.includes('||')) return null;
  const match = LOWER_BOUNDED_RANGE.exec(range.trim());
  if (match === null) return null;
  const [, major = '', minor = '', patch = ''] = match;
  return [Number(major), Number(minor), Number(patch)];
}

function baseImageProblems(dockerfile: string): string[] {
  const problems: string[] = [];
  for (const stage of parseStages(dockerfile)) {
    if (stage.image === undefined) continue;
    const label = stageLabel(stage);
    // An ARG can be overridden at build time, so a variable target cannot be
    // audited: fail closed instead of checking a value that may not be used.
    if (stage.target.includes('$')) {
      problems.push(`${label}: expected a literal reference`);
      continue;
    }
    if (stage.image.repository !== 'node') continue;
    const tag = stage.image.tag;
    if (tag === undefined || !PINNED_NODE_TAG.test(tag)) {
      problems.push(`${label}: expected an exact patch tag`);
      continue;
    }
    const version = parseVersion(tag);
    if (version === null || !atLeast(version, NODE_SECURITY_FLOOR)) {
      problems.push(`${label}: below the 22.23.4 security floor`);
    }
  }
  return problems;
}

describe('Dockerfile Node.js base images', () => {
  it('pins every node stage to an exact patch version at or above the security floor', () => {
    // Filter inline so the audit cannot pass by parsing no Node stage at all.
    const nodeStages = parseStages(DOCKERFILE).filter((stage) => stage.image?.repository === 'node');
    expect(nodeStages.length).toBeGreaterThan(0);
    expect(baseImageProblems(DOCKERFILE)).toEqual([]);
  });
});

describe('Node toolchain declarations', () => {
  it.each([
    { range: '>=22', minimum: null },
    { range: '22.x', minimum: null },
    { range: 'lts/*', minimum: null },
    { range: '>=22.23.4 || 22.0.0', minimum: null },
    { range: '>=22.23.4', minimum: [22, 23, 4] },
    { range: '^22.24.0', minimum: [22, 24, 0] },
    { range: '~22.24.0', minimum: [22, 24, 0] },
    { range: '22.24.0', minimum: [22, 24, 0] },
    { range: '>=22.23.4 <23', minimum: [22, 23, 4] },
  ])('reads the minimum of $range as $minimum', ({ range, minimum }) => {
    expect(minimumOfRange(range)).toEqual(minimum);
  });

  it('declares a manifest floor at or above the security floor', () => {
    const minimum = minimumOfRange(MANIFEST.engines?.node ?? '');
    expect(minimum).not.toBeNull();
    expect(atLeast(minimum ?? [0, 0, 0], NODE_SECURITY_FLOOR)).toBe(true);
  });

  it('mirrors the manifest range in the lockfile root metadata', () => {
    expect(LOCKFILE.packages?.['']?.engines?.node).toBe(MANIFEST.engines?.node);
  });

  it.each([
    { pin: '22.24.0', version: [22, 24, 0] },
    { pin: 'v22.24.0', version: [22, 24, 0] },
    { pin: '22', version: null },
    { pin: '22.24', version: null },
    { pin: 'lts/*', version: null },
  ])('parses the .nvmrc pin $pin as $version', ({ pin, version }) => {
    expect(parseVersion(pin)).toEqual(version);
  });

  it('pins .nvmrc to an exact version at or above the floor and the manifest', () => {
    const pinned = parseVersion(NVMRC);
    const manifestMinimum = minimumOfRange(MANIFEST.engines?.node ?? '');
    expect(pinned).not.toBeNull();
    expect(manifestMinimum).not.toBeNull();
    expect(atLeast(pinned ?? [0, 0, 0], NODE_SECURITY_FLOOR)).toBe(true);
    expect(atLeast(pinned ?? [0, 0, 0], manifestMinimum ?? [0, 0, 0])).toBe(true);
  });

  it('keeps every Node image stage at or above the manifest minimum', () => {
    const manifestMinimum = minimumOfRange(MANIFEST.engines?.node ?? '');
    expect(manifestMinimum).not.toBeNull();
    const nodeImages = parseStages(DOCKERFILE)
      .map((stage) => stage.image)
      .filter((image): image is ImageReference => image?.repository === 'node');
    expect(nodeImages.length).toBeGreaterThan(0);
    for (const image of nodeImages) {
      const version = parseVersion(image.tag ?? '');
      expect(version).not.toBeNull();
      expect(atLeast(version ?? [0, 0, 0], manifestMinimum ?? [0, 0, 0])).toBe(true);
    }
  });
});

describe('toolchain documentation', () => {
  it('names the floor and the pin in README.md', () => {
    expect(README).toContain('22.23.4');
    expect(README).toContain('.nvmrc');
    expect(README).toContain('nvm use');
  });

  it('names the floor in AGENTS.md', () => {
    expect(AGENTS).toContain('22.23.4');
  });
});

describe('Dockerfile stage parsing', () => {
  it('does not audit a stage reference as an image', () => {
    const stages = parseStages('FROM node:22.24.0-bookworm-slim AS deps\nFROM deps AS build');
    expect(stages.map((stage) => stage.image)).toEqual([
      { repository: 'node', tag: '22.24.0-bookworm-slim' },
      undefined,
    ]);
  });

  it.each([
    { label: 'an uppercase instruction', dockerfile: 'FROM node:22.24.0-bookworm-slim AS deps', problems: [] },
    { label: 'a lowercase instruction', dockerfile: 'from node:22.24.0-bookworm-slim AS deps', problems: [] },
    {
      label: 'a literal platform flag',
      dockerfile: 'FROM --platform=linux/amd64 node:22.24.0-bookworm-slim AS deps',
      problems: [],
    },
    {
      label: 'an expanded platform flag',
      dockerfile: 'FROM --platform=$BUILDPLATFORM node:22.24.0-bookworm-slim AS deps',
      problems: [],
    },
    { label: 'leading whitespace', dockerfile: '  FROM node:22.24.0-bookworm-slim AS deps', problems: [] },
    {
      // A bad tag behind the same form proves the form is read, not skipped.
      label: 'leading whitespace with a floating tag',
      dockerfile: '  FROM node:22 AS deps',
      problems: ['deps (FROM node:22): expected an exact patch tag'],
    },
    {
      label: 'a registry-qualified image',
      dockerfile: 'FROM docker.io/library/node:22.24.0-bookworm-slim AS deps',
      problems: [],
    },
    {
      label: 'a registry-qualified image with a floating tag',
      dockerfile: 'FROM docker.io/library/node:22 AS deps',
      problems: ['deps (FROM docker.io/library/node:22): expected an exact patch tag'],
    },
    {
      label: 'a continued instruction',
      dockerfile: 'FROM --platform=linux/amd64 \\\n  node:22.24.0-bookworm-slim AS deps',
      problems: [],
    },
    {
      label: 'a continued instruction with a floating tag',
      dockerfile: 'FROM --platform=linux/amd64 \\\n  node:22 AS deps',
      problems: ['deps (FROM node:22): expected an exact patch tag'],
    },
    {
      label: 'a comment before the stage',
      dockerfile: '# pinned\nFROM node:22.24.0-bookworm-slim AS deps',
      problems: [],
    },
    {
      label: 'a tag with a digest',
      dockerfile: 'FROM node:22.24.0-bookworm-slim@sha256:deadbeef AS deps',
      problems: [],
    },
    {
      label: 'a stage reference',
      dockerfile: 'FROM node:22.24.0-bookworm-slim AS deps\nFROM deps AS build',
      problems: [],
    },
    {
      label: 'a floating tag',
      dockerfile: 'from node:22 AS deps',
      problems: ['deps (FROM node:22): expected an exact patch tag'],
    },
    {
      label: 'a floating tag behind a platform flag',
      dockerfile: 'FROM --platform=linux/amd64 node:latest AS deps',
      problems: ['deps (FROM node:latest): expected an exact patch tag'],
    },
    {
      label: 'an untagged image',
      dockerfile: 'FROM node AS deps',
      problems: ['deps (FROM node): expected an exact patch tag'],
    },
    {
      label: 'a digest-only image',
      dockerfile: 'FROM node@sha256:deadbeef AS deps',
      problems: ['deps (FROM node@sha256:deadbeef): expected an exact patch tag'],
    },
    {
      label: 'a tag below the security floor',
      dockerfile: 'FROM node:22.23.3-bookworm-slim AS deps',
      problems: ['deps (FROM node:22.23.3-bookworm-slim): below the 22.23.4 security floor'],
    },
    {
      label: 'a variable target',
      dockerfile: 'FROM ${NODE_IMAGE} AS deps',
      problems: ['deps (FROM ${NODE_IMAGE}): expected a literal reference'],
    },
  ])('reports $label', ({ dockerfile, problems }) => {
    expect(baseImageProblems(dockerfile)).toEqual(problems);
  });
});
