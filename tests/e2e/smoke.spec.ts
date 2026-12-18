import { expect, test } from '@playwright/test';

test('dev login, create a link, see it on the dashboard', async ({ page }) => {
  await page.goto('/dev-login');
  await expect(page).toHaveURL(/\/dashboard$/);

  const slug = `e2e-${Date.now().toString(36)}`;
  const target = `https://example.com/e2e/${slug}`;
  await page.getByLabel('Slug').fill(slug);
  await page.getByLabel('Target URL').fill(target);
  await page.getByRole('button', { name: 'Create link' }).click();

  const card = page.locator('[data-link-row]', { has: page.getByRole('link', { name: slug }) });
  await expect(card).toBeVisible();
  await expect(card.getByText(target)).toBeVisible();

  // A reserved slug is rejected by the server; the form maps the code back to
  // the slug field and shows the alert without leaving the page.
  await page.getByLabel('Slug').fill('healthz');
  await page.getByLabel('Target URL').fill('https://example.com/reserved');
  await page.getByRole('button', { name: 'Create link' }).click();

  const error = page.locator('#slug-error');
  await expect(error).toBeVisible();
  await expect(error).toContainText('reserved');
  await expect(page.getByLabel('Slug')).toHaveAttribute('aria-invalid', 'true');
});

test('health probe and unknown slug render in a real browser', async ({ page }) => {
  const health = await page.goto('/healthz');
  expect(health?.status()).toBe(200);
  await expect(page.locator('body')).toContainText('"db":"ok"');

  const missing = await page.goto('/no-such-link-xyz');
  expect(missing?.status()).toBe(404);
  await expect(page.getByRole('heading', { name: 'No link here' })).toBeVisible();
});

test('a 404 keeps the signed-in shell at 390px', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto('/dev-login');

  const missing = await page.goto('/no-such-link-xyz');
  expect(missing?.status()).toBe(404);
  await expect(page.locator('#primary-nav')).toBeHidden();
  await expect(page.getByRole('link', { name: 'Open dashboard' })).toBeVisible();

  await page.locator('[data-account-menu-toggle]').click();
  const panel = page.locator('#account-menu-panel');
  await expect(panel.getByRole('link', { name: 'Dashboard' })).toBeVisible();
  await expect(panel.getByText('Signed in as')).toBeVisible();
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

test('the strict CSP raises no violations and the theme still persists', async ({ page }) => {
  const violations: string[] = [];
  page.on('console', (message) => {
    if (message.type() === 'error' && /content security policy|refused to/i.test(message.text())) {
      violations.push(message.text());
    }
  });
  page.on('pageerror', (error) => violations.push(error.message));

  await page.goto('/dev-login');
  const html = page.locator('html');
  const initial = await html.getAttribute('data-theme');
  expect(['dark', 'light']).toContain(initial);
  const flipped = initial === 'dark' ? 'light' : 'dark';

  await page.locator('[data-theme-toggle]').click();
  await expect(html).toHaveAttribute('data-theme', flipped);
  await page.reload();
  await expect(html).toHaveAttribute('data-theme', flipped);

  for (const path of ['/', '/dashboard', '/no-such-link-xyz']) {
    await page.goto(path);
  }

  expect(violations).toEqual([]);
});
