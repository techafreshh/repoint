import { expect, test, type Page } from '@playwright/test';
import { createLink, signIn, uniqueSlug } from '../helpers/repoint.js';

const DESKTOP_UA =
  'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Safari/537.36';
const SLACKBOT_UA = 'Slackbot-LinkExpanding 1.0 (+https://api.slack.com/robots)';
const CURL_UA = 'curl/7.88.1';
const CSV_HEADER =
  'ts,method,path,status,ua,referer,device,bot,target_version,visitor_hash,duplicate';

async function hit(page: Page, slug: string, userAgent: string): Promise<void> {
  const response = await page.request.get(`/${slug}`, {
    headers: { 'user-agent': userAgent },
    maxRedirects: 0,
  });
  expect(response.status()).toBe(302);
}

test('lists every raw hit and exports the log as CSV', async ({ page }) => {
  await signIn(page);
  const slug = uniqueSlug('raw');
  await createLink(page, slug);

  await hit(page, slug, DESKTOP_UA);
  await hit(page, slug, SLACKBOT_UA);
  // Same desktop family inside the 30 s window -> a labeled duplicate, still kept.
  await hit(page, slug, DESKTOP_UA);

  await page.goto(`/links/${slug}`);
  const section = page.locator('#raw-hits');
  await expect(section.locator('[data-hit-row]')).toHaveCount(3);
  await expect(section.locator('[data-hit-bot-label]')).toHaveText('Slackbot-LinkExpanding');
  await expect(section.locator('[data-hit-duplicate-label]')).toHaveText('Duplicate');

  const csvHref = await section.locator('[data-export="csv"]').getAttribute('href');
  expect(csvHref).toBeTruthy();
  const response = await page.request.get(csvHref ?? '');
  expect(response.status()).toBe(200);
  const lines = (await response.text()).trimEnd().split('\n');
  expect(lines[0]).toBe(CSV_HEADER);
  expect(lines).toHaveLength(4);

  // The raw filter bar narrows the table in place (the same query contract as analytics).
  await section.getByText('Bots', { exact: true }).click();
  await section.getByRole('button', { name: 'Filter hits' }).click();
  await expect(page).toHaveURL(/kind=bot/);
  await expect(page.locator('#raw-hits [data-hit-row]')).toHaveCount(1);
  await expect(page.locator('#raw-hits [data-hit-bot="1"]')).toHaveCount(1);
});

test('labels a device-classified bot without a named rule as a bot, not a human', async ({ page }) => {
  await signIn(page);
  const slug = uniqueSlug('raw-curl');
  await createLink(page, slug);
  await hit(page, slug, CURL_UA);

  await page.goto(`/links/${slug}`);
  await expect(
    page.locator('[data-analytics-summary] [data-human-clicks]'),
  ).toHaveAttribute('data-human-clicks', '0');
  await expect(page.locator('[data-analytics-summary] [data-bot-hits]')).toHaveAttribute(
    'data-bot-hits',
    '1',
  );

  const section = page.locator('#raw-hits');
  await expect(section.locator('[data-hit-row]')).toHaveCount(1);
  await expect(section.locator('[data-hit-bot="1"]')).toHaveCount(1);
  await expect(section.locator('[data-hit-bot-label]')).toHaveText('unlabeled');
  await expect(section.getByText('Human', { exact: true })).toHaveCount(0);

  await section.getByText('Bots', { exact: true }).click();
  await section.getByRole('button', { name: 'Filter hits' }).click();
  await expect(page).toHaveURL(/kind=bot/);
  await expect(page.locator('#raw-hits [data-hit-row]')).toHaveCount(1);

  await page.goto('/dashboard');
  await expect(
    page.locator(`[data-link-row][data-slug="${slug}"] [data-human-clicks]`),
  ).toHaveAttribute('data-human-clicks', '0');
});

test('stacks the raw-hit rows at 390px and 360px without horizontal scroll', async ({ page }) => {
  await signIn(page);
  const slug = uniqueSlug('raw-mobile');
  await createLink(page, slug);
  await hit(page, slug, DESKTOP_UA);

  for (const viewport of [
    { width: 390, height: 844 },
    { width: 360, height: 800 },
  ]) {
    await page.setViewportSize(viewport);
    await page.goto(`/links/${slug}`);

    await expect(page.locator('#raw-hits [data-hit-row]')).toHaveCount(1);
    // Below sm the header row is hidden and each hit is a stacked card.
    await expect(page.locator('#raw-hits thead')).toBeHidden();
    // The export controls stay visible at the narrowest supported width.
    await expect(page.locator('#raw-hits [data-export="csv"]')).toBeVisible();
    await expect(page.locator('#raw-hits [data-export="json"]')).toBeVisible();
    const overflow = await page.evaluate<number>(
      'document.documentElement.scrollWidth - window.innerWidth',
    );
    expect(overflow, `${viewport.width}px`).toBeLessThanOrEqual(0);
  }
});
