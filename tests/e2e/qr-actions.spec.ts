import { readFileSync } from 'node:fs';
import { expect, test, type Locator, type Page } from '@playwright/test';

async function signIn(page: Page): Promise<void> {
  await page.goto('/dev-login');
  await expect(page).toHaveURL(/\/dashboard$/);
}

async function createLink(page: Page, slug: string, target = `https://example.com/${slug}`): Promise<void> {
  await page.getByLabel('Slug').fill(slug);
  await page.getByLabel('Target URL').fill(target);
  await page.getByRole('button', { name: 'Create link' }).click();
  await expect(page.locator(`[data-link-row][data-slug="${slug}"]`)).toBeVisible();
}

function uniqueSlug(prefix: string): string {
  return `${prefix}-${Date.now().toString(36)}-${Math.floor(Math.random() * 1e4).toString(36)}`;
}

async function download(control: Locator, page: Page): Promise<{ name: string; body: Buffer }> {
  const [event] = await Promise.all([page.waitForEvent('download'), control.click()]);
  const path = await event.path();
  if (!path) throw new Error('download has no path');
  return { name: event.suggestedFilename(), body: readFileSync(path) };
}

test('downloads SVG and PNG from a dashboard row', async ({ page }) => {
  await signIn(page);
  const slug = uniqueSlug('qr');
  await createLink(page, slug);

  const row = page.locator(`[data-link-row][data-slug="${slug}"]`);
  const svg = await download(
    row.getByRole('link', { name: `Download QR code for ${slug} as SVG` }),
    page,
  );
  expect(svg.name).toBe(`${slug}-qr.svg`);
  expect(svg.body.toString('utf8')).toContain('<svg');

  const png = await download(
    row.getByRole('link', { name: `Download QR code for ${slug} as PNG` }),
    page,
  );
  expect(png.name).toBe(`${slug}-qr.png`);
  expect([...png.body.subarray(0, 4)]).toEqual([0x89, 0x50, 0x4e, 0x47]);
});

test('collapses into a disclosure at 390px without horizontal scroll', async ({ page }) => {
  await signIn(page);
  const slug = uniqueSlug('qrm');
  await createLink(page, slug);

  await page.setViewportSize({ width: 390, height: 844 });
  await page.reload();

  const row = page.locator(`[data-link-row][data-slug="${slug}"]`);
  const menu = row.locator('[data-qr-menu]');
  await expect(menu).toBeVisible();
  await expect(
    row.getByRole('link', { name: `Download QR code for ${slug} as SVG` }),
  ).toBeHidden();

  await menu.locator('summary').click();
  await expect(menu.locator('[data-qr-menu-panel]')).toBeVisible();

  const png = await download(
    menu.getByRole('link', { name: `Download QR code for ${slug} as PNG` }),
    page,
  );
  expect(png.name).toBe(`${slug}-qr.png`);

  const overflow = await page.evaluate<number>('document.documentElement.scrollWidth - window.innerWidth');
  expect(overflow).toBeLessThanOrEqual(0);
});

test('shows the QR failed toast and re-enables the control', async ({ page }) => {
  await signIn(page);
  const slug = uniqueSlug('qrerr');
  await createLink(page, slug);

  const row = page.locator(`[data-link-row][data-slug="${slug}"]`);
  const control = row.getByRole('link', { name: `Download QR code for ${slug} as SVG` });
  await page.route('**/api/links/*/qr.svg', (route) =>
    route.fulfill({ status: 500, contentType: 'application/json', body: '{"error":"internal_error"}' }),
  );

  await control.click();

  const toast = page.locator('[data-qr-toast]');
  await expect(toast).toHaveText('QR failed');
  await expect(control).not.toHaveAttribute('aria-disabled', 'true');
});

test('exposes the same downloads in the link-detail summary', async ({ page }) => {
  await signIn(page);
  const slug = uniqueSlug('qrd');
  await createLink(page, slug);
  await page.goto(`/links/${slug}`);

  const summary = page.locator('section[aria-labelledby="summary-heading"]');
  const svg = await download(
    summary.getByRole('link', { name: `Download QR code for ${slug} as SVG` }),
    page,
  );
  expect(svg.name).toBe(`${slug}-qr.svg`);
});
