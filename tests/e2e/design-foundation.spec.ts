import { expect, test } from '@playwright/test';

const PATHS = ['/', '/dashboard', '/account/sessions', '/docs', '/no-such-link-xyz'];

test('the shell fits 360px and 390px without horizontal scroll', async ({ page }) => {
  await page.goto('/dev-login');
  for (const width of [360, 390]) {
    await page.setViewportSize({ width, height: 800 });
    for (const path of PATHS) {
      await page.goto(path);
      const overflow = await page.evaluate<number>('document.documentElement.scrollWidth - window.innerWidth');
      expect(overflow, `${path} overflows at ${width}px`).toBeLessThanOrEqual(0);
    }
  }
});

test('below sm the primary nav collapses into the account menu', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto('/dev-login');

  await expect(page.locator('#primary-nav')).toBeHidden();
  const toggle = page.locator('[data-account-menu-toggle]');
  await expect(toggle).toBeVisible();
  await expect(toggle).toHaveAttribute('aria-expanded', 'false');

  await toggle.click();
  await expect(toggle).toHaveAttribute('aria-expanded', 'true');
  const panel = page.locator('#account-menu-panel');
  await expect(panel).toBeVisible();
  await expect(panel.getByRole('link', { name: 'Dashboard' })).toBeVisible();
  await expect(panel.getByRole('link', { name: 'Docs' })).toBeVisible();

  await page.keyboard.press('Escape');
  await expect(toggle).toHaveAttribute('aria-expanded', 'false');
  await expect(toggle).toBeFocused();

  await toggle.click();
  await page.locator('header a[aria-label="Repoint home"]').click();
  await expect(toggle).toHaveAttribute('aria-expanded', 'false');
});

test('the account menu closes when focus leaves it', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto('/dev-login');

  const toggle = page.locator('[data-account-menu-toggle]');
  const panel = page.locator('#account-menu-panel');
  const items = panel.locator('a, button');

  await toggle.click();
  await expect(toggle).toHaveAttribute('aria-expanded', 'true');
  // The panel's visibility is transitioned; wait until it is focusable.
  await expect(panel).toBeVisible();

  // Moving focus between the toggle and the panel items keeps it open.
  const count = await items.count();
  for (let index = 0; index < count; index++) {
    await page.keyboard.press('Tab');
    await expect(items.nth(index)).toBeFocused();
    await expect(toggle).toHaveAttribute('aria-expanded', 'true');
  }

  // One more Tab leaves the disclosure: it closes instead of staying open.
  await page.keyboard.press('Tab');
  await expect(toggle).toHaveAttribute('aria-expanded', 'false');
  await expect(panel).toBeHidden();
});

test('the primary nav is visible at desktop width', async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 720 });
  await page.goto('/dev-login');

  const nav = page.locator('#primary-nav');
  await expect(nav).toBeVisible();
  await expect(nav.getByRole('link', { name: 'Dashboard' })).toBeVisible();
  await expect(nav.getByRole('link', { name: 'Docs' })).toBeVisible();
});
