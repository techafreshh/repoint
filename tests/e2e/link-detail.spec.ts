import { expect, test, type Page } from '@playwright/test';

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

async function csrfToken(page: Page): Promise<string> {
  const token = await page.locator('#repoint-form input[name="_csrf"]').getAttribute('value');
  expect(token).toBeTruthy();
  return token ?? '';
}

async function repointViaApi(page: Page, slug: string, targetUrl: string): Promise<void> {
  const response = await page.request.patch(`/api/links/${slug}/target`, {
    headers: { 'x-csrf-token': await csrfToken(page) },
    // The fixture targets may not be reachable from the test network; the
    // point of these cases is the limit/history state, not the probe outcome.
    data: { targetUrl, confirmWarning: true },
  });
  expect(response.status(), await response.text()).toBe(200);
}

test('warns on a bad target, requires confirmation and then records version 2', async ({ page }) => {
  await signIn(page);
  const slug = uniqueSlug('warn');
  await createLink(page, slug);
  await page.goto(`/links/${slug}`);

  await page.getByLabel('New target URL').fill('http://127.0.0.1:9/');
  await page.getByRole('button', { name: 'Repoint target' }).click();

  const warning = page.locator('#health-warning');
  await expect(warning).toBeVisible();
  await expect(warning).toContainText('health_warning');
  await expect(page.locator('#confirm-warning')).toBeVisible();
  await expect(page.locator('#repoint-submit')).toBeDisabled();

  await page.locator('#confirm-warning').check();
  await expect(page.locator('#repoint-submit')).toBeEnabled();
  await page.locator('#repoint-submit').click();

  await expect(page.locator('[data-history-row][data-version="2"]')).toBeVisible();
  await expect(page.getByText('2 of 3 repoints left').first()).toBeVisible();
});

test('switches to the disabled upgrade state after three repoints', async ({ page }) => {
  await signIn(page);
  const slug = uniqueSlug('limit');
  await createLink(page, slug);
  await page.goto(`/links/${slug}`);

  for (const targetUrl of ['https://example.com/b', 'https://example.com/c', 'https://example.com/d']) {
    await repointViaApi(page, slug, targetUrl);
  }
  await page.reload();

  await expect(page.getByText('0 of 3 repoints left').first()).toBeVisible();
  const submit = page.locator('#repoint-submit');
  await expect(submit).toBeDisabled();
  await expect(submit).toHaveText('Upgrade to repoint more');
  await expect(page.getByLabel('New target URL')).toBeDisabled();
});

test('reconciles every count when a stale page hits the repoint limit', async ({ page }) => {
  await signIn(page);
  const slug = uniqueSlug('stale');
  await createLink(page, slug);
  await page.goto(`/links/${slug}`);
  await repointViaApi(page, slug, 'https://example.com/b');
  await repointViaApi(page, slug, 'https://example.com/c');
  await page.reload();
  await expect(page.locator('#last-repoint-warning')).toBeVisible();

  // The final repoint is consumed in another tab, so this page is stale.
  await repointViaApi(page, slug, 'https://example.com/d');
  await page.getByLabel('New target URL').fill('https://example.com/e');
  await page.getByRole('button', { name: 'Repoint target' }).click();

  await expect(page.locator('#repoint-submit')).toHaveText('Upgrade to repoint more');
  await expect(page.locator('#repoint-submit')).toBeDisabled();
  await expect(page.locator('[data-repoints-left]')).toHaveText('0 of 3 repoints left');
  await expect(page.locator('#repoint-count')).toHaveText('0 of 3 repoints left');
  await expect(page.locator('#last-repoint-warning')).toHaveCount(0);
});

test('stacks history rows with every field label at 390px', async ({ page }) => {
  await signIn(page);
  const slug = uniqueSlug('stack');
  await createLink(page, slug);
  await page.goto(`/links/${slug}`);
  await repointViaApi(page, slug, 'https://example.com/b');

  await page.setViewportSize({ width: 390, height: 844 });
  await page.reload();

  const rows = page.locator('[data-history-row]');
  await expect(rows).toHaveCount(2);
  const first = rows.first();
  for (const label of ['Version', 'Target', 'Health', 'Who', 'When']) {
    await expect(first.getByText(label, { exact: true })).toBeVisible();
  }

  const boxes = await rows.evaluateAll((elements) =>
    elements.map((element) => {
      const rect = element.getBoundingClientRect();
      return { x: rect.x, y: rect.y, width: rect.width };
    }),
  );
  expect(boxes[1]!.x).toBe(boxes[0]!.x);
  expect(boxes[1]!.y).toBeGreaterThan(boxes[0]!.y);

  const overflow = await page.evaluate<number>('document.documentElement.scrollWidth - window.innerWidth');
  expect(overflow).toBeLessThanOrEqual(0);
});

test('shows a network_error alert when the repoint request fails', async ({ page }) => {
  await signIn(page);
  const slug = uniqueSlug('network');
  await createLink(page, slug);
  await page.goto(`/links/${slug}`);

  await page.route('**/api/links/*/target', (route) => route.abort());
  await page.getByLabel('New target URL').fill('https://example.com/b');
  await page.getByRole('button', { name: 'Repoint target' }).click();

  const error = page.locator('#repoint-error');
  await expect(error).toBeVisible();
  await expect(error).toContainText('network_error');
});
