import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { expect, test, type APIResponse, type Page } from '@playwright/test';
import { createLink, signIn, uniqueSlug } from '../helpers/repoint.js';

const REPO_ROOT = fileURLToPath(new URL('../../', import.meta.url));
const EVIDENCE_PATH = fileURLToPath(new URL('../../docs/EVIDENCE.md', import.meta.url));

const DESKTOP_UA =
  'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Safari/537.36';
const IPHONE_UA =
  'Mozilla/5.0 (iPhone; CPU iPhone OS 17_5 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.5 Mobile/15E148 Safari/604.1';
const ANDROID_UA =
  'Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Mobile Safari/537.36';
const SLACKBOT_UA = 'Slackbot-LinkExpanding 1.0 (+https://api.slack.com/robots)';
const CURL_UA = 'curl/7.88.1';

const CSV_HEADER =
  'ts,method,path,status,ua,referer,device,bot,target_version,visitor_hash,duplicate';

interface ExportHit {
  bot: string | null;
  duplicate: boolean;
}

async function hit(page: Page, slug: string, userAgent: string): Promise<void> {
  const response = await page.request.get(`/${slug}`, {
    headers: { 'user-agent': userAgent },
    maxRedirects: 0,
  });
  expect(response.status()).toBe(302);
}

async function exportHits(page: Page, slug: string, query = 'kind=all'): Promise<ExportHit[]> {
  const response = await page.request.get(`/api/links/${slug}/hits.json?${query}`);
  expect(response.status(), await response.text()).toBe(200);
  return (await response.json()) as ExportHit[];
}

async function csvLines(page: Page, href: string): Promise<string[]> {
  const response = await page.request.get(href);
  expect(response.status()).toBe(200);
  return (await response.text()).trimEnd().split('\n');
}

/**
 * The black-box counterpart of the canonical human predicate
 * (`COALESCE(device_class, '') <> 'bot' AND bot_name IS NULL AND is_duplicate = 0`):
 * the dashboard number must equal what the owner's own export says, not a
 * separately computed guess.
 */
test('dashboard human clicks reconcile with the raw export on a synthetic dataset', async ({
  page,
}) => {
  await signIn(page);
  const slug = uniqueSlug('accept');
  await createLink(page, slug, `https://example.com/${slug}`);

  await hit(page, slug, DESKTOP_UA);
  await hit(page, slug, IPHONE_UA);
  await hit(page, slug, ANDROID_UA);
  await hit(page, slug, SLACKBOT_UA);
  // Same desktop family inside the 30 s window: kept raw, excluded from humans.
  await hit(page, slug, DESKTOP_UA);
  // A device-classified bot with no named rule (curl): still a bot, not a human.
  await hit(page, slug, CURL_UA);

  const rows = await exportHits(page, slug);
  expect(rows).toHaveLength(6);
  const humanCount = rows.filter((row) => row.bot === null && !row.duplicate).length;
  expect(humanCount).toBe(3);
  const bots = rows.filter((row) => row.bot !== null);
  expect(bots).toHaveLength(2);
  expect(bots.map((row) => row.bot).sort()).toEqual(['Slackbot-LinkExpanding', 'unlabeled']);
  expect(rows.filter((row) => row.bot === null && row.duplicate)).toHaveLength(1);

  await page.goto('/dashboard');
  await expect(
    page.locator(`[data-link-row][data-slug="${slug}"] [data-human-clicks]`),
  ).toHaveAttribute('data-human-clicks', String(humanCount));

  await page.goto(`/links/${slug}`);
  await expect(
    page.locator('[data-analytics-summary] [data-human-clicks]'),
  ).toHaveAttribute('data-human-clicks', String(humanCount));

  // The raw table and both exports carry the same six rows, bots and duplicate included.
  await expect(page.locator('#raw-hits [data-hit-row]')).toHaveCount(rows.length);
  const csvHref = await page.locator('#raw-hits [data-export="csv"]').getAttribute('href');
  expect(csvHref).toBeTruthy();
  const lines = await csvLines(page, csvHref ?? '');
  expect(lines[0]).toBe(CSV_HEADER);
  expect(lines).toHaveLength(rows.length + 1);

  expect(await exportHits(page, slug, 'kind=human')).toHaveLength(humanCount);
});

/**
 * A client address arriving in X-Forwarded-For must never come back out in a
 * response or a header. Storage and log proof for the same sweep lives in
 * tests/integration/server-boot.test.ts, which owns the real-process harness.
 */
test('a forwarded-address request sweep never echoes the address', async ({ page }) => {
  await signIn(page);
  const slug = uniqueSlug('forwarded');
  await createLink(page, slug, `https://example.com/${slug}`);

  const address = '203.0.113.7';
  const paths = [
    `/${slug}`,
    '/healthz',
    '/dashboard',
    `/links/${slug}`,
    `/api/links/${slug}/hits.json`,
    '/missing',
    '/login',
  ];

  for (const path of paths) {
    const response: APIResponse = await page.request.get(path, {
      headers: { 'x-forwarded-for': address },
      maxRedirects: 0,
    });
    expect(response.status(), path).toBeLessThan(500);
    expect(await response.text(), path).not.toContain(address);
    expect(JSON.stringify(response.headers()), path).not.toContain(address);
  }
});

interface EvidenceRow {
  id: string;
  status: string;
  evidence: string;
}

/** Table rows whose first cell is a criterion ID such as `F7` or `Q4-db`. */
function evidenceRows(markdown: string): EvidenceRow[] {
  return markdown
    .split('\n')
    .filter((line) => line.trim().startsWith('|'))
    .map((line) => line.split('|').slice(1, -1).map((cell) => cell.trim()))
    .filter((cells) => /^[FQW]\d+(-[a-z0-9-]+)?$/.test(cells[0] ?? ''))
    .map((cells) => ({
      id: cells[0] ?? '',
      status: cells[2] ?? '',
      evidence: cells.slice(3).join(' | '),
    }));
}

/** The PRD's 9 functional, 8 quality and 3 outside-witness criteria. */
const EXPECTED_BASE_IDS = [
  ...Array.from({ length: 9 }, (_, index) => `F${index + 1}`),
  ...Array.from({ length: 8 }, (_, index) => `Q${index + 1}`),
  ...Array.from({ length: 3 }, (_, index) => `W${index + 1}`),
];

/**
 * The evidence index is only worth trusting if a machine can check it: every
 * DONE row must point at a file that exists, every PENDING row must say why.
 */
test('the evidence bundle indexes every success criterion with an artifact or a reason', () => {
  const markdown = readFileSync(EVIDENCE_PATH, 'utf8');
  expect(markdown).toContain('npm test && npm run test:e2e');

  const rows = evidenceRows(markdown);
  expect(rows.length).toBeGreaterThanOrEqual(EXPECTED_BASE_IDS.length);

  for (const row of rows) {
    expect(['DONE', 'PENDING'], row.id).toContain(row.status);
    if (row.status === 'DONE') {
      const paths = [...row.evidence.matchAll(/`([^`]+)`/g)].map((match) => match[1] ?? '');
      expect(
        paths.some((path) => existsSync(join(REPO_ROOT, path))),
        `${row.id}: ${paths.join(', ')}`,
      ).toBe(true);
    } else {
      const reason = row.evidence.replace(/`[^`]*`/g, '').trim();
      expect(reason.length, row.id).toBeGreaterThanOrEqual(20);
      expect(reason, row.id).not.toMatch(/TODO|TBD/);
    }
  }

  const baseIds = new Set(rows.map((row) => row.id.split('-')[0] ?? ''));
  expect([...baseIds].sort()).toEqual([...EXPECTED_BASE_IDS].sort());
});
