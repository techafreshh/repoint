import { expect, test, type Page } from '@playwright/test';

async function signIn(page: Page): Promise<void> {
  await page.goto('/dev-login');
  await expect(page).toHaveURL(/\/dashboard$/);
}

async function createLink(page: Page, slug: string): Promise<void> {
  await page.getByLabel('Slug').fill(slug);
  await page.getByLabel('Target URL').fill(`https://example.com/${slug}`);
  await page.getByRole('button', { name: 'Create link' }).click();
  await expect(page.locator(`[data-link-row][data-slug="${slug}"]`)).toBeVisible();
}

function uniqueSlug(prefix: string): string {
  return `${prefix}-${Date.now().toString(36)}-${Math.floor(Math.random() * 1e4).toString(36)}`;
}

async function openDialog(page: Page, slug: string): Promise<void> {
  await page.goto(`/links/${slug}`);
  await page.locator('#delete-open').click();
  await expect(page.locator('#delete-dialog')).toBeVisible();
}

test('deletes a link after typing its slug, then the public URL is 410', async ({ page }) => {
  await signIn(page);
  const slug = uniqueSlug('delete');
  await createLink(page, slug);
  await openDialog(page, slug);

  const confirm = page.locator('#delete-confirm');
  const input = page.locator('#delete-confirm-slug');
  await expect(confirm).toBeDisabled();

  await input.fill(`${slug}-wrong`);
  await expect(confirm).toBeDisabled();

  await input.fill(slug);
  await expect(confirm).toBeEnabled();
  await confirm.click();

  await expect(page).toHaveURL(/\/dashboard$/);
  await expect(page.locator(`[data-link-row][data-slug="${slug}"]`)).toHaveCount(0);

  await page.goto(`/${slug}`);
  await expect(page.getByRole('heading', { name: 'This link was removed' })).toBeVisible();
});

test('keeps the dialog open with an error alert when the request fails', async ({ page }) => {
  await signIn(page);
  const slug = uniqueSlug('abort');
  await createLink(page, slug);
  await openDialog(page, slug);

  await page.route('**/api/links/*', (route) => route.abort());
  await page.locator('#delete-confirm-slug').fill(slug);
  await page.locator('#delete-confirm').click();

  const error = page.locator('#delete-error');
  await expect(error).toBeVisible();
  await expect(error).toContainText('Delete failed');
  await expect(page.locator('#delete-confirm')).toBeEnabled();
  await expect(page).toHaveURL(new RegExp(`/links/${slug}$`));
});

test('fits the dialog at 390x844 without horizontal scrolling', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await signIn(page);
  const slug = uniqueSlug('mobile');
  await createLink(page, slug);
  await openDialog(page, slug);

  const overflow = await page.evaluate<number>('document.documentElement.scrollWidth - window.innerWidth');
  expect(overflow).toBeLessThanOrEqual(0);

  const box = await page.locator('#delete-confirm').boundingBox();
  expect(box).not.toBeNull();
  expect(box!.x).toBeGreaterThanOrEqual(0);
  expect(box!.x + box!.width).toBeLessThanOrEqual(390);
  await expect(page.locator('#delete-confirm')).toBeVisible();
});
