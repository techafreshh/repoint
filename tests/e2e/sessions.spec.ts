import { expect, test } from '@playwright/test';

test('the account menu opens the sessions page and signs out the current session', async ({ page }) => {
  await page.goto('/dev-login');
  await page.locator('[data-account-menu-toggle]').click();
  await page.getByRole('menuitem', { name: 'Sessions' }).click();

  await expect(page).toHaveURL(/\/account\/sessions$/);
  const current = page.locator('[data-session-row][data-current="true"]');
  await expect(current).toHaveCount(1);
  await expect(current.getByText('This session')).toBeVisible();

  await current.getByRole('button', { name: 'Sign out' }).click();
  await expect(page).toHaveURL(/\/$/);

  await page.goto('/dashboard');
  await expect(page).toHaveURL(/\/login$/);
});

test('one browser can revoke another browser session', async ({ page, browser, baseURL }) => {
  const contextB = await browser.newContext({ baseURL });
  try {
    const pageB = await contextB.newPage();

    await page.goto('/dev-login');
    await page.goto('/account/sessions');
    const cleanup = page.getByRole('button', { name: 'Sign out other sessions' });
    if (await cleanup.isEnabled()) {
      await cleanup.click();
      await expect(page).toHaveURL(/notice=others/);
    }

    await pageB.goto('/dev-login');
    await page.goto('/account/sessions');

    const other = page.locator('[data-session-row][data-current="false"]');
    await expect(other).toHaveCount(1);
    await other.getByRole('button', { name: 'Revoke' }).click();
    await expect(page).toHaveURL(/notice=revoked/);
    await expect(page.getByText('Session revoked')).toBeVisible();

    await pageB.goto('/dashboard');
    await expect(pageB).toHaveURL(/\/login$/);
    await page.goto('/dashboard');
    await expect(page).toHaveURL(/\/dashboard$/);
  } finally {
    await contextB.close();
  }
});
