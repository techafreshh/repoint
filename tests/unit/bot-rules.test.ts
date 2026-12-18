import { describe, expect, it } from 'vitest';
import { labelBot } from '../../src/hits/bot-rules.js';

// Captured user-agent strings; committed here so the suite never fetches them.
const SLACKBOT = 'Slackbot-LinkExpanding 1.0 (+https://api.slack.com/robots)';
const DISCORD = 'Mozilla/5.0 (compatible; Discordbot/2.0; +https://discordapp.com)';
const TELEGRAM = 'TelegramBot (like TwitterBot)';
const TWITTER = 'Twitterbot/1.0';
const FACEBOOK = 'facebookexternalhit/1.1 (+http://www.facebook.com/externalhit_uatext.php)';
const WHATSAPP = 'WhatsApp/2.23.20.0 A';
const GOOGLE = 'Mozilla/5.0 (compatible; Googlebot/2.1; +http://www.google.com/bot.html)';
const BING = 'Mozilla/5.0 (compatible; bingbot/2.0; +http://www.bing.com/bingbot.htm)';
const APPLE = 'Mozilla/5.0 (compatible; Applebot/0.2; +http://www.apple.com/go/applebot)';
const LINKEDIN = 'LinkedInBot/1.0 (compatible; Mozilla/5.0; Apache-HttpClient +http://www.linkedin.com)';
const PINTEREST = 'Pinterest/0.2 (+http://www.pinterest.com/bot.html)';
const EMBEDLY = 'Mozilla/5.0 (compatible; Embedly/1.0; +http://support.embedly.com)';
const IFRAMELY = 'Iframely/1.3.1 (+https://iframely.com/docs/about)';
const GENERIC_PREVIEW = 'SomePreviewBot/1.0';

const IPHONE_SAFARI =
  'Mozilla/5.0 (iPhone; CPU iPhone OS 18_1 like Mac OS X) AppleWebKit/605.1.15 Version/18.1 Mobile/15E148 Safari/604.1';
const WINDOWS_CHROME =
  'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Safari/537.36';

describe('labelBot', () => {
  it.each([
    ['Slack link expanding', SLACKBOT, 'Slackbot-LinkExpanding'],
    ['Discord', DISCORD, 'Discordbot'],
    ['Telegram before Twitter', TELEGRAM, 'TelegramBot'],
    ['Twitter', TWITTER, 'Twitterbot'],
    ['Facebook external hit', FACEBOOK, 'facebookexternalhit'],
    ['WhatsApp', WHATSAPP, 'WhatsApp'],
    ['Google', GOOGLE, 'Googlebot'],
    ['Bing', BING, 'Bingbot'],
    ['Apple', APPLE, 'Applebot'],
    ['LinkedIn', LINKEDIN, 'LinkedInBot'],
    ['Pinterest', PINTEREST, 'Pinterest'],
    ['Embedly', EMBEDLY, 'Embedly'],
    ['Iframely', IFRAMELY, 'Iframely'],
    ['generic preview bot', GENERIC_PREVIEW, 'generic'],
  ] as const)('labels %s', (_label, userAgent, expected) => {
    expect(labelBot(userAgent)).toBe(expected);
  });

  it('returns null for human and missing agents', () => {
    expect(labelBot(IPHONE_SAFARI)).toBeNull();
    expect(labelBot(WINDOWS_CHROME)).toBeNull();
    expect(labelBot('')).toBeNull();
    expect(labelBot(undefined)).toBeNull();
  });

  it('is case-insensitive', () => {
    expect(labelBot(DISCORD.toUpperCase())).toBe('Discordbot');
  });
});
