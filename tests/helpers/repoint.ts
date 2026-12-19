import { createServer } from 'node:http';
import { expect, type Page } from '@playwright/test';

/**
 * A deterministic stand-in for the two external targets: local pages with
 * distinct headings so the browser assertion never depends on the network.
 */
export interface TargetFixture {
  origin: string;
  targetA: string;
  targetB: string;
  close(): Promise<void>;
}

const HEADINGS: Readonly<Record<string, string>> = {
  '/a': 'Target A',
  '/b': 'Target B',
};

export async function startTargetFixture(): Promise<TargetFixture> {
  const server = createServer((request, response) => {
    const path = new URL(request.url ?? '/', 'http://fixture').pathname;
    const heading = HEADINGS[path];
    if (heading === undefined) {
      response.writeHead(404, { 'content-type': 'text/plain', 'cache-control': 'no-store' });
      response.end('not found');
      return;
    }
    response.writeHead(200, { 'content-type': 'text/html; charset=utf-8', 'cache-control': 'no-store' });
    response.end(`<!doctype html><html><body><h1>${heading}</h1></body></html>`);
  });

  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
  const address = server.address();
  if (address === null || typeof address === 'string') throw new Error('expected a TCP address');
  const origin = `http://127.0.0.1:${address.port}`;

  return {
    origin,
    targetA: `${origin}/a`,
    targetB: `${origin}/b`,
    close: () =>
      new Promise<void>((resolve, reject) => {
        server.closeAllConnections();
        server.close((error) => (error ? reject(error) : resolve()));
      }),
  };
}

export async function signIn(page: Page): Promise<void> {
  await page.goto('/dev-login');
  await expect(page).toHaveURL(/\/dashboard$/);
}

export function uniqueSlug(prefix: string): string {
  return `${prefix}-${Date.now().toString(36)}-${Math.floor(Math.random() * 1e4).toString(36)}`;
}

export async function createLink(
  page: Page,
  slug: string,
  targetUrl = `https://example.com/${slug}`,
): Promise<void> {
  await page.getByLabel('Slug').fill(slug);
  await page.getByLabel('Target URL').fill(targetUrl);
  await page.getByRole('button', { name: 'Create link' }).click();
  await expect(page.locator(`[data-link-row][data-slug="${slug}"]`)).toBeVisible();
}

async function csrfToken(page: Page): Promise<string> {
  const response = await page.request.get('/api/csrf');
  expect(response.status(), await response.text()).toBe(200);
  return ((await response.json()) as { csrfToken: string }).csrfToken;
}

/**
 * Swaps the active target through the owner API. The CSRF token comes from
 * `GET /api/csrf`, the JSON-client path, rather than the repoint form markup.
 * `confirmWarning` is set because the local fixture is a loopback address the
 * outbound probe blocks; this test proves the swap and the browser cache
 * behavior, not the probe.
 */
export async function repointViaApi(page: Page, slug: string, targetUrl: string): Promise<void> {
  const response = await page.request.patch(`/api/links/${slug}/target`, {
    headers: { 'x-csrf-token': await csrfToken(page) },
    data: { targetUrl, confirmWarning: true },
  });
  expect(response.status(), await response.text()).toBe(200);
}
