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

test('creates a link from the dashboard form and lists it', async ({ page }) => {
  await signIn(page);
  const slug = `e2e-${Date.now().toString(36)}`;
  await createLink(page, slug);

  const row = page.locator(`[data-link-row][data-slug="${slug}"]`);
  await expect(row.getByRole('link', { name: slug, exact: true })).toHaveAttribute('href', `/links/${slug}`);
  await expect(row).toContainText(`https://example.com/${slug}`);
  await expect(row.getByText(/^(ok|warn|error)$/)).toBeVisible();
});

test('shows slug_taken next to the slug input and keeps the target', async ({ page }) => {
  await signIn(page);
  const slug = `dup-${Date.now().toString(36)}`;
  await createLink(page, slug);

  await page.getByLabel('Slug').fill(slug);
  await page.getByLabel('Target URL').fill('https://example.com/second');
  await page.getByRole('button', { name: 'Create link' }).click();

  const error = page.locator('#slug-error');
  await expect(error).toBeVisible();
  await expect(error).toContainText('slug_taken');
  await expect(page.locator('#slug')).toHaveAttribute('aria-invalid', 'true');
  await expect(page.locator('#slug')).toHaveAttribute('aria-errormessage', 'slug-error');
  await expect(page.locator('#targetUrl')).toHaveValue('https://example.com/second');
});

test('stacks three links as cards at 390px without horizontal scroll', async ({ page }) => {
  await signIn(page);
  const stamp = Date.now().toString(36);
  const slugs = [0, 1, 2].map((index) => `stack-${stamp}-${index}`);
  for (const slug of slugs) await createLink(page, slug);

  await page.setViewportSize({ width: 390, height: 844 });
  await page.reload();

  const rowSlugs = await page
    .locator('[data-link-row]')
    .evaluateAll((rows) => rows.map((row) => row.getAttribute('data-slug') ?? ''));
  const ours = rowSlugs.filter((slug) => slugs.includes(slug));
  expect(ours).toHaveLength(3);

  const boxes = [];
  for (const slug of ours) {
    const box = await page.locator(`[data-link-row][data-slug="${slug}"]`).boundingBox();
    expect(box, `${slug} has no box`).not.toBeNull();
    boxes.push(box!);
  }
  expect(boxes[1]!.x).toBe(boxes[0]!.x);
  expect(boxes[2]!.x).toBe(boxes[0]!.x);
  expect(boxes[1]!.y).toBeGreaterThan(boxes[0]!.y);
  expect(boxes[2]!.y).toBeGreaterThan(boxes[1]!.y);

  const overflow = await page.evaluate<number>('document.documentElement.scrollWidth - window.innerWidth');
  expect(overflow).toBeLessThanOrEqual(0);
});

test('disables the submit and reveals the skeleton while a create is pending', async ({ page }) => {
  await signIn(page);
  const slug = `pending-${Date.now().toString(36)}`;
  await page.getByLabel('Slug').fill(slug);
  await page.getByLabel('Target URL').fill('https://example.com/pending');

  await page.route('**/api/links', async (route) => {
    await new Promise((resolve) => setTimeout(resolve, 1_500));
    await route.continue();
  });

  await page.getByRole('button', { name: 'Create link' }).click();
  const submit = page.locator('#create-submit');
  await expect(submit).toBeDisabled();
  await expect(submit).toHaveText('Creating…');
  await expect(page.locator('#links-loading')).toBeVisible();
  await expect(page.locator('#links-region')).toHaveAttribute('aria-busy', 'true');

  // The delayed response lands, reloads, and the row appears.
  await expect(page.locator(`[data-link-row][data-slug="${slug}"]`)).toBeVisible({ timeout: 10_000 });
});
