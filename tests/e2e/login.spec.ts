import { expect, test } from '@playwright/test';

test('/login fits 360px and renders the auth card', async ({ page }) => {
  await page.setViewportSize({ width: 360, height: 800 });
  const response = await page.goto('/login');
  expect(response?.status()).toBe(200);
  await expect(page.getByRole('heading', { name: 'Sign in' })).toBeVisible();
  await expect(page.getByRole('link', { name: 'Sign in with GitHub' })).toBeVisible();
  await expect(page.locator('main').getByText('Privacy:', { exact: false })).toBeVisible();

  const overflow = await page.evaluate<number>('document.documentElement.scrollWidth - window.innerWidth');
  expect(overflow).toBeLessThanOrEqual(0);
});

test('the sign-in control reports its loading state', async ({ page }) => {
  await page.goto('/login');
  // Capture phase: cancel the navigation while still letting the page handler run.
  await page.evaluate(`
    document.addEventListener('click', function (event) {
      var target = event.target;
      if (target instanceof Element && target.closest('[data-login-submit]')) event.preventDefault();
    }, { capture: true });
  `);

  const link = page.locator('[data-login-submit]');
  await expect(link).toHaveText('Sign in with GitHub');
  await link.click();
  await expect(link).toHaveText('Redirecting...');
  await expect(link).toHaveAttribute('aria-busy', 'true');
});

test('the callback renders the error alert without a state cookie', async ({ page }) => {
  const response = await page.goto('/auth/github/callback?code=x&state=y');
  expect(response?.status()).toBe(400);
  await expect(page.getByRole('alert')).toContainText('Sign-in failed');
});

test('signing out from the account menu ends the session', async ({ page }) => {
  await page.goto('/dev-login');
  await expect(page).toHaveURL(/\/dashboard$/);

  await page.locator('[data-account-menu-toggle]').click();
  await page.getByRole('menuitem', { name: 'Sign out' }).click();
  await expect(page).toHaveURL(/\/$/);

  await page.goto('/dashboard');
  await expect(page).toHaveURL(/\/login$/);
});
