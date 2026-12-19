import { expect, test, type Page } from '@playwright/test';

const DESKTOP_UA =
  'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Safari/537.36';
const IPHONE_UA =
  'Mozilla/5.0 (iPhone; CPU iPhone OS 17_5 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.5 Mobile/15E148 Safari/604.1';
const ANDROID_UA =
  'Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Mobile Safari/537.36';
const IPAD_UA =
  'Mozilla/5.0 (iPad; CPU OS 17_5 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.5 Mobile/15E148 Safari/604.1';
const SLACKBOT_UA = 'Slackbot-LinkExpanding 1.0 (+https://api.slack.com/robots)';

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

async function hit(page: Page, slug: string, userAgent: string): Promise<void> {
  const response = await page.request.get(`/${slug}`, {
    headers: { 'user-agent': userAgent },
    maxRedirects: 0,
  });
  expect(response.status()).toBe(302);
}

async function repointViaApi(page: Page, slug: string, targetUrl: string): Promise<void> {
  const token = await page.locator('#repoint-form input[name="_csrf"]').getAttribute('value');
  expect(token).toBeTruthy();
  const response = await page.request.patch(`/api/links/${slug}/target`, {
    headers: { 'x-csrf-token': token ?? '' },
    data: { targetUrl, confirmWarning: true },
  });
  expect(response.status(), await response.text()).toBe(200);
}

test('shows No clicks yet before the first hit', async ({ page }) => {
  await signIn(page);
  const slug = uniqueSlug('an-empty');
  await createLink(page, slug);
  await page.goto(`/links/${slug}`);

  await expect(page.getByText('No clicks yet')).toBeVisible();
  await expect(page.locator('[data-analytics-chart]')).toHaveCount(0);
});

test('keeps the pre-filled instant when the filter form is re-applied', async ({ page }) => {
  await signIn(page);
  const slug = uniqueSlug('an-instant');
  await createLink(page, slug);
  await hit(page, slug, DESKTOP_UA);
  await page.goto(`/links/${slug}`);

  const from = page.locator('#analytics-from');
  const to = page.locator('#analytics-to');
  const beforeFrom = await from.inputValue();
  const beforeTo = await to.inputValue();
  // A mid-hour extent must survive as an instant, not collapse to a date.
  expect(beforeFrom).toContain('T');
  expect(beforeTo).toContain('T');

  await page.getByRole('button', { name: 'Apply filters' }).click();
  await expect(from).toHaveValue(beforeFrom);
  await expect(to).toHaveValue(beforeTo);
  await expect(page.locator('[data-human-clicks]')).toHaveAttribute('data-human-clicks', '1');
});

test('reconciles hits, marks a swap and stacks the filtered views', async ({ page }) => {
  await signIn(page);
  const slug = uniqueSlug('an-full');
  await createLink(page, slug);
  await page.goto(`/links/${slug}`);

  await hit(page, slug, DESKTOP_UA);
  await hit(page, slug, IPHONE_UA);
  await hit(page, slug, ANDROID_UA);
  await hit(page, slug, SLACKBOT_UA);
  // Same desktop family inside the 30 s window -> duplicate, not a second human.
  await hit(page, slug, DESKTOP_UA);

  await page.reload();
  await expect(page.locator('[data-human-clicks]')).toHaveAttribute('data-human-clicks', '3');
  await expect(page.locator('[data-bot-hits]')).toHaveAttribute('data-bot-hits', '1');
  await expect(page.locator('[data-duplicates]')).toHaveAttribute('data-duplicates', '1');
  await expect(page.locator('svg[data-chart-kind="human"]')).toBeVisible();
  await expect(page.locator('[data-series="bot"]')).toHaveCount(0);
  await expect(page.locator('[data-marker="v1"]')).toBeVisible();

  await repointViaApi(page, slug, 'https://example.com/b');
  await hit(page, slug, IPAD_UA);
  await page.reload();

  await expect(page.locator('[data-human-clicks]')).toHaveAttribute('data-human-clicks', '4');
  await expect(page.locator('[data-marker="v2"]')).toBeVisible();
  await expect(page.locator('[data-marker-legend="v2"]')).toContainText('v2 ·');

  await page.getByText('All (stacked)', { exact: true }).click();
  await page.getByRole('button', { name: 'Apply filters' }).click();
  await expect(page).toHaveURL(/kind=all/);
  await expect(page.locator('svg[data-chart-kind="all"]')).toBeVisible();
  for (const key of ['human', 'bot', 'duplicate']) {
    await expect(page.locator(`[data-chart-legend] [data-series="${key}"]`)).toBeVisible();
  }
});

test('stacks filters and keeps the chart inside 390px', async ({ page }) => {
  await signIn(page);
  const slug = uniqueSlug('an-mobile');
  await createLink(page, slug);
  await hit(page, slug, DESKTOP_UA);

  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto(`/links/${slug}?kind=all`);

  const from = await page.locator('#analytics-from').boundingBox();
  const to = await page.locator('#analytics-to').boundingBox();
  expect(from).not.toBeNull();
  expect(to).not.toBeNull();
  expect(to!.x).toBe(from!.x);
  expect(to!.y).toBeGreaterThan(from!.y);

  await expect(page.locator('[data-analytics-chart]')).toBeVisible();
  const card = await page.locator('[data-analytics-chart]').boundingBox();
  const svg = await page.locator('[data-analytics-chart] svg').boundingBox();
  expect(svg!.width).toBeLessThanOrEqual(card!.width);

  const axisWidths = () =>
    page.evaluate<{ clientWidth: number; scrollWidth: number }>(
      `(() => {
        const axis = document.querySelector('[data-y-axis]');
        if (!axis) throw new Error('y-axis gutter is missing');
        return { clientWidth: axis.clientWidth, scrollWidth: axis.scrollWidth };
      })()`,
    );
  const narrow = await axisWidths();
  expect(narrow.scrollWidth).toBeLessThanOrEqual(narrow.clientWidth);

  // The e2e server's database is in-memory and unreachable from this process, so
  // a five-digit tick is injected instead of seeded: this measures the gutter's
  // CSS contract, not the data behind it.
  await page.evaluate(
    `(() => {
      const tick = document.querySelector('[data-y-axis] span');
      if (tick) tick.textContent = '12000';
    })()`,
  );
  const wide = await axisWidths();
  expect(wide.scrollWidth).toBeLessThanOrEqual(wide.clientWidth);

  const overflow = await page.evaluate<number>(
    'document.documentElement.scrollWidth - window.innerWidth',
  );
  expect(overflow).toBeLessThanOrEqual(0);
});

test('keeps hourly axis labels apart at 360px and 390px', async ({ page }) => {
  await signIn(page);
  const slug = uniqueSlug('an-axis');
  await createLink(page, slug);
  await hit(page, slug, DESKTOP_UA);

  const to = new Date();
  const from = new Date(to.getTime() - 12 * 3_600_000);
  const range = `from=${from.toISOString()}&to=${to.toISOString()}`;

  for (const width of [360, 390]) {
    await page.setViewportSize({ width, height: 844 });
    await page.goto(`/links/${slug}?${range}`);
    await expect(page.locator('[data-analytics-chart]')).toBeVisible();

    const ticks = page.locator('[data-axis-tick]');
    await expect(ticks).toHaveCount(2);
    const boxes = await ticks.evaluateAll((nodes) =>
      nodes.map((node) => {
        const rect = node.getBoundingClientRect();
        return { left: rect.left, right: rect.right };
      }),
    );
    for (let i = 1; i < boxes.length; i += 1) {
      expect(boxes[i]!.left - boxes[i - 1]!.right, `width ${width}`).toBeGreaterThanOrEqual(8);
    }
  }
});
