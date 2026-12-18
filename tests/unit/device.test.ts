import { describe, expect, it } from 'vitest';
import { classifyUserAgent } from '../../src/hits/device.js';

const IPHONE =
  'Mozilla/5.0 (iPhone; CPU iPhone OS 17_5 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.5 Mobile/15E148 Safari/604.1';
const IPAD =
  'Mozilla/5.0 (iPad; CPU OS 17_5 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.5 Mobile/15E148 Safari/604.1';
const ANDROID_PHONE =
  'Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Mobile Safari/537.36';
const ANDROID_TABLET =
  'Mozilla/5.0 (Linux; Android 13; SM-X700) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Safari/537.36';
const WINDOWS_CHROME =
  'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Safari/537.36';
const GOOGLEBOT = 'Mozilla/5.0 (compatible; Googlebot/2.1; +http://www.google.com/bot.html)';
const KINDLE_SILK =
  'Mozilla/5.0 (Linux; U; Android 9; KFONWI Build/PS7326; Silk/120.3.3 like Chrome/120.0.0.0 Safari/537.36)';
// No literal "bot" token: only the bot-rules label can make these bots.
const WHATSAPP = 'WhatsApp/2.23.20.0 A';
const IFRAMELY = 'Iframely/1.3.1 (+https://iframely.com/docs/about)';

describe('classifyUserAgent', () => {
  it.each([
    ['iPhone Safari', IPHONE, 'mobile', 'ios-phone'],
    ['iPad Safari', IPAD, 'tablet', 'ios-tablet'],
    ['Android phone Chrome', ANDROID_PHONE, 'mobile', 'android-phone'],
    ['Android tablet Chrome without Mobile', ANDROID_TABLET, 'tablet', 'android-tablet'],
    ['Windows Chrome', WINDOWS_CHROME, 'desktop', 'desktop'],
    ['Googlebot', GOOGLEBOT, 'bot', 'bot'],
    ['Kindle Silk', KINDLE_SILK, 'tablet', 'tablet'],
    ['WhatsApp preview', WHATSAPP, 'bot', 'bot'],
    ['Iframely preview', IFRAMELY, 'bot', 'bot'],
    ['missing user-agent', undefined, 'desktop', 'desktop'],
  ] as const)('classifies %s', (_label, userAgent, deviceClass, family) => {
    expect(classifyUserAgent(userAgent)).toEqual({ deviceClass, family });
  });

  it('is case-insensitive', () => {
    expect(classifyUserAgent(IPHONE.toUpperCase()).deviceClass).toBe('mobile');
    expect(classifyUserAgent('CURL/8.4.0').deviceClass).toBe('bot');
  });
});
