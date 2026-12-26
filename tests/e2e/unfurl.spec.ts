import { expect, test, type Page } from '@playwright/test';
import { createLink, repointViaApi, signIn, startTargetFixture, uniqueSlug } from '../helpers/repoint.js';

interface Unfurler {
  platform: string;
  userAgent: string;
  botName: string;
}

const SLACK: Unfurler = {
  platform: 'Slack',
  userAgent: 'Slackbot-LinkExpanding 1.0 (+https://api.slack.com/robots)',
  botName: 'Slackbot-LinkExpanding',
};

// Captured unfurl user agents; committed here so the suite never fetches them.
const UNFURLERS: readonly Unfurler[] = [
  SLACK,
  {
    platform: 'Discord',
    userAgent: 'Mozilla/5.0 (compatible; Discordbot/2.0; +https://discordapp.com)',
    botName: 'Discordbot',
  },
  { platform: 'WhatsApp', userAgent: 'WhatsApp/2.23.20.0 A', botName: 'WhatsApp' },
  { platform: 'Telegram', userAgent: 'TelegramBot (like TwitterBot)', botName: 'TelegramBot' },
];

/**
 * The subset of the owner JSON export this spec reads. `bot` is the effective
 * label `hitBotLabel()` derives - the named rule, else `unlabeled` for a
 * device-classified bot, else null - not the raw `hits.bot_name` column.
 */
interface ExportedHit {
  ua: string | null;
  bot: string | null;
  status: number | null;
  target_version: number;
  duplicate: boolean;
}

async function unfurl(
  page: Page,
  slug: string,
  userAgent: string,
): Promise<{ status: number; location: string | undefined }> {
  const response = await page.request.get(`/${slug}`, {
    headers: { 'user-agent': userAgent },
    maxRedirects: 0,
  });
  return { status: response.status(), location: response.headers()['location'] };
}

async function exportedHits(page: Page, slug: string): Promise<ExportedHit[]> {
  const response = await page.request.get(`/api/links/${slug}/hits.json`);
  expect(response.status(), await response.text()).toBe(200);
  return (await response.json()) as ExportedHit[];
}

function hitsFor(hits: ExportedHit[], unfurler: Unfurler): ExportedHit[] {
  return hits.filter((hit) => hit.ua === unfurler.userAgent);
}

test('every chat unfurler gets a 302 and a labeled raw hit', async ({ page }) => {
  const fixture = await startTargetFixture();
  try {
    await signIn(page);
    const slug = uniqueSlug('unfurl');
    await createLink(page, slug, fixture.targetA);

    for (const unfurler of UNFURLERS) {
      const result = await unfurl(page, slug, unfurler.userAgent);
      expect(result.status, unfurler.platform).toBe(302);
      expect(result.location, unfurler.platform).toBe(fixture.targetA);
    }

    const hits = await exportedHits(page, slug);
    for (const unfurler of UNFURLERS) {
      const matching = hitsFor(hits, unfurler);
      expect(matching, unfurler.platform).toHaveLength(1);
      expect(matching[0]?.bot, unfurler.platform).toBe(unfurler.botName);
      expect(matching[0]?.status, unfurler.platform).toBe(302);
    }
  } finally {
    await fixture.close();
  }
});

test('after a repoint a chat unfurler reaches the new target', async ({ page }) => {
  const fixture = await startTargetFixture();
  try {
    await signIn(page);
    const slug = uniqueSlug('unfurl-swap');
    await createLink(page, slug, fixture.targetA);

    const before = await unfurl(page, slug, SLACK.userAgent);
    expect(before.status).toBe(302);
    expect(before.location).toBe(fixture.targetA);

    await repointViaApi(page, slug, fixture.targetB);

    for (const unfurler of UNFURLERS) {
      const result = await unfurl(page, slug, unfurler.userAgent);
      expect(result.status, unfurler.platform).toBe(302);
      expect(result.location, unfurler.platform).toBe(fixture.targetB);
    }

    // v1 answered the pre-swap request; every post-repoint hit is on v2.
    const secondVersion = (await exportedHits(page, slug)).filter((hit) => hit.target_version === 2);
    expect(secondVersion).toHaveLength(UNFURLERS.length);
    for (const unfurler of UNFURLERS) {
      expect(hitsFor(secondVersion, unfurler)[0]?.bot, unfurler.platform).toBe(unfurler.botName);
    }
  } finally {
    await fixture.close();
  }
});
