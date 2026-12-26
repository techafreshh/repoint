import { expect, test } from '@playwright/test';

const DOCS = [
  { path: '/docs', heading: 'Documentation' },
  { path: '/docs/design', heading: 'Design reference' },
  { path: '/docs/analytics', heading: 'Analytics' },
  { path: '/docs/export', heading: 'Raw export' },
  { path: '/docs/privacy', heading: 'Privacy' },
  { path: '/docs/abuse', heading: 'Abuse contact' },
];

const DOC_LINKS = ['/docs/analytics', '/docs/export', '/docs/privacy', '/docs/abuse', '/docs/design'];

test('the home footer points each promise at its own document', async ({ page }) => {
  await page.goto('/');
  const footer = page.locator('footer');
  await expect(footer.getByRole('link', { name: 'Analytics' })).toHaveAttribute('href', '/docs/analytics');
  await expect(footer.getByRole('link', { name: 'Raw export' })).toHaveAttribute('href', '/docs/export');
  await expect(footer.getByRole('link', { name: 'Privacy' })).toHaveAttribute('href', '/docs/privacy');
  await expect(footer.getByRole('link', { name: 'Abuse contact' })).toHaveAttribute('href', '/docs/abuse');
});

test('every docs path renders its page', async ({ page }) => {
  for (const doc of DOCS) {
    const response = await page.goto(doc.path);
    expect(response?.status(), doc.path).toBe(200);
    await expect(
      page.getByRole('heading', { level: 1, name: doc.heading }),
      doc.path,
    ).toBeVisible();
  }
});

test('the docs index links to every document', async ({ page }) => {
  await page.goto('/docs');
  const index = page.getByRole('list', { name: 'Documentation index' });
  await expect(index.getByRole('link')).toHaveCount(DOC_LINKS.length);
  for (const href of DOC_LINKS) {
    await expect(index.locator(`a[href="${href}"]`), href).toHaveCount(1);
  }
});

test('docs pages fit 360px and 390px without horizontal scroll', async ({ page }) => {
  for (const width of [360, 390]) {
    await page.setViewportSize({ width, height: 800 });
    for (const doc of DOCS) {
      await page.goto(doc.path);
      const documentOverflow = await page.evaluate<number>(
        'document.documentElement.scrollWidth - window.innerWidth',
      );
      const mainOverflow = await page.evaluate<number>(
        `(() => { const main = document.querySelector('#main'); return main ? main.scrollWidth - main.clientWidth : 0; })()`,
      );
      expect(documentOverflow, `${doc.path} overflows at ${width}px`).toBeLessThanOrEqual(0);
      expect(mainOverflow, `${doc.path} scrolls sideways in #main at ${width}px`).toBeLessThanOrEqual(0);
    }
  }
});
