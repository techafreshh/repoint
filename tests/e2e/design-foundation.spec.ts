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

test('below lg the sidebar collapses into the navigation overlay', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto('/dev-login');

  // The sidebar is the desktop nav; on mobile it is behind the menu button.
  const sidebar = page.locator('aside nav[aria-label="Primary"]');
  await expect(sidebar).toBeHidden();

  await page.getByRole('button', { name: 'Open navigation' }).click();
  const overlay = page.getByRole('dialog', { name: 'Navigation' });
  await expect(overlay).toBeVisible();
  await expect(overlay.getByRole('link', { name: 'Dashboard' })).toBeVisible();
  await expect(overlay.getByRole('link', { name: 'Docs' })).toBeVisible();

  const toggle = overlay.locator('[data-account-menu-toggle]');
  await expect(toggle).toHaveAttribute('aria-expanded', 'false');
  await toggle.click();
  await expect(toggle).toHaveAttribute('aria-expanded', 'true');
  await expect(overlay.locator('#account-menu-panel')).toBeVisible();

  await page.keyboard.press('Escape');
  await expect(overlay).toBeHidden();
});

test('the account menu manages focus like a menu and closes when focus leaves', async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 720 });
  await page.goto('/dev-login');

  const toggle = page.locator('[data-account-menu-toggle]');
  const panel = page.locator('#account-menu-panel');
  const items = panel.getByRole('menuitem');

  await toggle.click();
  await expect(toggle).toHaveAttribute('aria-expanded', 'true');
  await expect(panel).toBeVisible();

  // Opening a menu moves focus to its first item.
  await expect(items.first()).toBeFocused();

  // Tabbing through the items keeps it open.
  const count = await items.count();
  for (let index = 1; index < count; index++) {
    await page.keyboard.press('Tab');
    await expect(items.nth(index)).toBeFocused();
    await expect(toggle).toHaveAttribute('aria-expanded', 'true');
  }

  // Tabbing past the last item closes it instead of leaving it open.
  await page.keyboard.press('Tab');
  await expect(toggle).toHaveAttribute('aria-expanded', 'false');
  await expect(panel).toBeHidden();
});

test('the sidebar nav is visible at desktop width', async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 720 });
  await page.goto('/dev-login');

  const nav = page.locator('aside nav[aria-label="Primary"]');
  await expect(nav).toBeVisible();
  await expect(nav.getByRole('link', { name: 'Dashboard' })).toBeVisible();
  await expect(nav.getByRole('link', { name: 'Docs' })).toBeVisible();
});
