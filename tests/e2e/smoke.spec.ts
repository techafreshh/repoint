import { expect, test } from '@playwright/test';

test('dev login, create a link, see it on the dashboard', async ({ page }) => {
  await page.goto('/dev-login');
  await expect(page).toHaveURL(/\/dashboard$/);

  const slug = `e2e-${Date.now().toString(36)}`;
  const target = `https://example.com/e2e/${slug}`;
  await page.getByLabel('Slug').fill(slug);
  await page.getByLabel('Target URL').fill(target);
  await page.getByRole('button', { name: 'Create link' }).click();

  const card = page.locator('li', { has: page.getByRole('link', { name: `/${slug}` }) });
  await expect(card).toBeVisible();
  await expect(card.getByText(target)).toBeVisible();
});

test('health probe and unknown slug render in a real browser', async ({ page }) => {
  const health = await page.goto('/healthz');
  expect(health?.status()).toBe(200);
  await expect(page.locator('body')).toContainText('"db":"ok"');

  const missing = await page.goto('/no-such-link-xyz');
  expect(missing?.status()).toBe(404);
  await expect(page.getByRole('heading', { name: 'No link here' })).toBeVisible();
});

test('changed routes fit a 390px viewport', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto('/dev-login');
  for (const path of ['/', '/dashboard', '/no-such-link-xyz']) {
    await page.goto(path);
    const overflow = await page.evaluate<number>('document.documentElement.scrollWidth - window.innerWidth');
    expect(overflow, `${path} overflows horizontally`).toBeLessThanOrEqual(0);
  }
});
