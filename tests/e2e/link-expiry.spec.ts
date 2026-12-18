import { expect, test, type Page } from '@playwright/test';

async function signIn(page: Page): Promise<void> {
  await page.goto('/dev-login');
  await expect(page).toHaveURL(/\/dashboard$/);
}

function uniqueSlug(prefix: string): string {
  return `${prefix}-${Date.now().toString(36)}-${Math.floor(Math.random() * 1e4).toString(36)}`;
}

/** `datetime-local` value for an instant, in the UTC interpretation the form uses. */
function utcInputValue(instant: Date): string {
  return instant.toISOString().slice(0, 16);
}

test('submits a future expiry as UTC and badges the row', async ({ page }) => {
  await signIn(page);
  const slug = uniqueSlug('sched');
  const expires = new Date(Date.now() + 365 * 86_400_000);

  await page.getByLabel('Slug').fill(slug);
  await page.getByLabel('Target URL').fill(`https://example.com/${slug}`);
  await page.getByLabel('Expiry').fill(utcInputValue(expires));
  await page.getByRole('button', { name: 'Create link' }).click();

  const row = page.locator(`[data-link-row][data-slug="${slug}"]`);
  await expect(row).toBeVisible();
  const expected = `${expires.toISOString().slice(0, 10)} ${expires.toISOString().slice(11, 16)} UTC`;
  await expect(row.locator('[data-expiry-state="scheduled"]')).toHaveText(`Expires ${expected}`);
});

test('reports invalid_expiry next to the expiry input for a past date', async ({ page }) => {
  await signIn(page);
  const slug = uniqueSlug('past');

  await page.getByLabel('Slug').fill(slug);
  await page.getByLabel('Target URL').fill(`https://example.com/${slug}`);
  await page.getByLabel('Expiry').fill(utcInputValue(new Date(Date.now() - 86_400_000)));
  await page.getByRole('button', { name: 'Create link' }).click();

  const error = page.locator('#expires-error');
  await expect(error).toBeVisible();
  await expect(error).toContainText('invalid_expiry');
  await expect(page.locator('#expiresAt')).toHaveAttribute('aria-invalid', 'true');
  await expect(page.locator('#expiresAt')).toHaveAttribute('aria-errormessage', 'expires-error');
  await expect(page.locator(`[data-link-row][data-slug="${slug}"]`)).toHaveCount(0);
});

test('turns a link Expired once its near-future expiry passes', async ({ page }) => {
  await signIn(page);
  const slug = uniqueSlug('soon');
  const csrf = await page.locator('#create-link-form input[name="_csrf"]').getAttribute('value');
  expect(csrf).toBeTruthy();

  const response = await page.request.post('/api/links', {
    headers: { 'x-csrf-token': csrf ?? '' },
    data: {
      slug,
      targetUrl: `https://example.com/${slug}`,
      expiresAt: new Date(Date.now() + 2_000).toISOString(),
    },
  });
  expect(response.status(), await response.text()).toBe(201);

  await expect(async () => {
    await page.reload();
    await expect(
      page.locator(`[data-link-row][data-slug="${slug}"] [data-expiry-state="expired"]`),
    ).toHaveText('Expired');
  }).toPass({ timeout: 15_000 });
});
