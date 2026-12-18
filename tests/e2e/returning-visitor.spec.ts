import { execFileSync } from 'node:child_process';
import { mkdirSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { expect, test, type Page } from '@playwright/test';
import { createLink, repointViaApi, signIn, startTargetFixture, uniqueSlug } from '../helpers/repoint.js';

const EVIDENCE_DIR = fileURLToPath(new URL('../../docs/evidence/no-store/', import.meta.url));

// Everything else curl prints (date, connection, content-length) changes per
// run; the ephemeral fixture origin is normalized so committed evidence stays
// byte-identical across runs.
const CONTRACT_HEADERS = /^(cache-control|pragma|expires|location):/i;

function normalizeCurlOutput(raw: string, targetOrigin: string): string {
  const [statusLine = '', ...headers] = raw.split(/\r?\n/);
  const kept = headers
    .filter((line) => CONTRACT_HEADERS.test(line))
    .map((line) => line.toLowerCase().replaceAll(targetOrigin, '<target>'));
  return `${statusLine}\n${kept.join('\n')}\n`;
}

/**
 * Asserts the redirect contract twice - once through the browser context's
 * HTTP client (GET) and once through curl (HEAD) - then archives the
 * normalized HEAD dump.
 */
async function archiveRedirectEvidence(
  page: Page,
  shortUrl: string,
  targetOrigin: string,
  expectedPath: string,
  fileName: string,
): Promise<void> {
  const response = await page.request.get(shortUrl, { maxRedirects: 0 });
  expect(response.status()).toBe(302);
  expect(response.headers()['cache-control']).toContain('no-store');

  const raw = execFileSync('curl', ['-sS', '-I', '--noproxy', '*', shortUrl], { encoding: 'utf8' });
  const statusLine = raw.split(/\r?\n/, 1)[0] ?? '';
  // A 301/308 here would let a browser cache the old target forever.
  expect(statusLine).toMatch(/^HTTP\/1\.1 302\b/);

  const evidence = normalizeCurlOutput(raw, targetOrigin);
  expect(evidence).toContain('cache-control: no-store');
  expect(evidence).toContain(`location: <target>${expectedPath}`);
  expect(evidence).not.toMatch(/\b(301|308)\b/);

  mkdirSync(EVIDENCE_DIR, { recursive: true });
  writeFileSync(`${EVIDENCE_DIR}${fileName}`, evidence);
}

test('returning visitor reaches new target', async ({ page }) => {
  const fixture = await startTargetFixture();
  try {
    await signIn(page);
    const slug = uniqueSlug('returning');
    await createLink(page, slug, fixture.targetA);
    const shortUrl = new URL(`/${slug}`, page.url()).toString();

    await page.goto(shortUrl);
    await expect(page).toHaveURL(fixture.targetA);
    await expect(page.getByRole('heading', { name: 'Target A' })).toBeVisible();
    await archiveRedirectEvidence(page, shortUrl, fixture.origin, '/a', 'before-swap.txt');

    await repointViaApi(page, slug, fixture.targetB);

    // Deliberately the same page and browser context: a fresh context would
    // start with an empty cache and hide a cached redirect.
    await page.goto(shortUrl);
    await expect(page).toHaveURL(fixture.targetB);
    await expect(page.getByRole('heading', { name: 'Target B' })).toBeVisible();
    await archiveRedirectEvidence(page, shortUrl, fixture.origin, '/b', 'after-swap.txt');
  } finally {
    await fixture.close();
  }
});
