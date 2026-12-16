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
