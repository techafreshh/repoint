import { existsSync, readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

function readDoc(name: string): string {
  return readFileSync(new URL(`../../docs/${name}`, import.meta.url), 'utf8');
}

const DEPLOY = readDoc('DEPLOY.md');
const RUNBOOK = readDoc('RUNBOOK.md');
const ANALYTICS = readDoc('ANALYTICS.md');
const ONBOARDING = readDoc('ONBOARDING.md');
const OPERATOR_DOCS = [DEPLOY, RUNBOOK, ANALYTICS, ONBOARDING];

/** The literals the issue's Acceptance section greps for. */
const REQUIRED_LITERALS: Array<{ file: string; text: string; literals: string[] }> = [
  { file: 'DEPLOY.md', text: DEPLOY, literals: ['docker compose up -d --build', 'repoint.techa.pro', 'Caddyfile'] },
  { file: 'RUNBOOK.md', text: RUNBOOK, literals: ['/healthz', 'backup.sh', 'restore.sh', 'admin.ts'] },
  { file: 'ANALYTICS.md', text: ANALYTICS, literals: ['A click does not prove', 'user-agent', 'preview', '30'] },
];

/** Each needle must first appear strictly after the previous one. */
function expectOrdered(text: string, needles: string[]): void {
  const haystack = text.toLowerCase();
  let cursor = -1;
  for (const needle of needles) {
    const index = haystack.indexOf(needle.toLowerCase());
    expect(index, `"${needle}" should appear after the previous step`).toBeGreaterThan(cursor);
    cursor = index;
  }
}

/**
 * Repo paths a reader could try to open. Trailing dots/commas come from the
 * prose around a path, not from the path itself.
 */
const PATH_PATTERN =
  /(?<![\w/.-])((?:scripts|tests|docs|src|views|public)\/[A-Za-z0-9_./-]+|Caddyfile|docker-compose\.yml|Dockerfile|\.env\.example)/g;

function referencedPaths(text: string): string[] {
  const paths = new Set<string>();
  for (const match of text.matchAll(PATH_PATTERN)) {
    const raw = match[1];
    if (raw === undefined) continue;
    const path = raw.replace(/[.-]+$/, '');
    // Evidence logs are run artifacts, not checked-in files.
    if (path.startsWith('docs/evidence/')) continue;
    paths.add(path);
  }
  return [...paths];
}

/** The body of one `## ` section, without its heading. */
function docSection(markdown: string, heading: string): string {
  const match = new RegExp(`^## ${heading}$`, 'm').exec(markdown);
  if (match === null) throw new Error(`missing "## ${heading}" section`);
  const rest = markdown.slice(match.index + match[0].length);
  const end = rest.search(/^## /m);
  return end === -1 ? rest : rest.slice(0, end);
}

describe('operator docs', () => {
  it.each(REQUIRED_LITERALS)('$file contains the required literals', ({ text, literals }) => {
    for (const literal of literals) expect(text).toContain(literal);
  });

  it('ONBOARDING.md lists create, repoint, export and restore in order', () => {
    expectOrdered(ONBOARDING, ['create', 'repoint', 'export', 'restore']);
    expectOrdered(ONBOARDING, ['post /api/links', '/target', 'hits.csv', 'restore.sh']);
  });

  it('every repo path the operator docs reference exists', () => {
    const missing = OPERATOR_DOCS.flatMap(referencedPaths).filter((path) => !existsSync(new URL(`../../${path}`, import.meta.url)));
    expect(missing).toEqual([]);
  });

  it('RUNBOOK.md names a real abuse contact channel', () => {
    const abuse = docSection(RUNBOOK, 'Abuse contact');
    expect(abuse).toContain('operator');
    expect(abuse).toContain('https://github.com/techafreshh/repoint/issues');
    expect(abuse).toContain('abuse: <slug>');
  });
});

describe('ANALYTICS.md zero buckets', () => {
  const prose = ANALYTICS.replace(/\s+/g, ' ');

  it('says a zero-height series is skipped and zero is the baseline plus joins', () => {
    expect(prose).toContain('a quiet hour is a zero-valued bucket');
    expect(prose).toContain('draws no band and no horizontal segment at zero');
    expect(prose).toContain('dashed baseline');
    expect(prose).toContain('joins at the bucket edges');
  });

  it('promises no drawn zero band or line', () => {
    expect(prose).not.toMatch(/flat zero/i);
    expect(prose).not.toMatch(/zero band/i);
  });
});
