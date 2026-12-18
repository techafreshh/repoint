import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

// 22.23.4 is the first 22.x release with the October 2026 security fixes
// (Brotli decoder RCE and the TLS hostname verification bypasses).
const NODE_SECURITY_FLOOR: [number, number, number] = [22, 23, 4];

// Both Node stages must name an exact patch of the slim Debian bookworm image;
// a floating tag would silently move on the next build.
const PINNED_NODE_TAG = /^\d+\.\d+\.\d+-bookworm-slim$/;

const DOCKERFILE = readFileSync(new URL('../../Dockerfile', import.meta.url), 'utf8');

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

function versionOf(tag: string): [number, number, number] | null {
  const match = /^(\d+)\.(\d+)\.(\d+)-/.exec(tag);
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
    const version = versionOf(tag);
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
