export interface BotRule {
  readonly name: string;
  readonly pattern: RegExp;
}

/**
 * Ordered bot and preview-unfurler rules. The first match wins and only names
 * the hit; nothing here suppresses or deletes a row.
 *
 * Ordering is load-bearing:
 * - named rules come before the generic fallback, because almost every named
 *   bot contains "bot";
 * - TelegramBot precedes Twitterbot, because Telegram's UA is literally
 *   "TelegramBot (like TwitterBot)".
 *
 * Patterns carry no `g`/`y` flag, so `.test()` is stateless across calls.
 */
export const BOT_RULES: readonly BotRule[] = [
  { name: 'Slackbot-LinkExpanding', pattern: /slackbot-linkexpanding/i },
  { name: 'Discordbot', pattern: /discordbot/i },
  { name: 'TelegramBot', pattern: /telegrambot/i },
  { name: 'Twitterbot', pattern: /twitterbot/i },
  { name: 'facebookexternalhit', pattern: /facebookexternalhit/i },
  { name: 'WhatsApp', pattern: /whatsapp/i },
  { name: 'Googlebot', pattern: /googlebot/i },
  { name: 'Bingbot', pattern: /bingbot/i },
  { name: 'Applebot', pattern: /applebot/i },
  { name: 'LinkedInBot', pattern: /linkedinbot/i },
  { name: 'Pinterest', pattern: /pinterest/i },
  { name: 'Embedly', pattern: /embedly/i },
  { name: 'Iframely', pattern: /iframely/i },
  { name: 'generic', pattern: /bot|crawler|spider|preview/i },
];

/** Best-effort label for a user-agent, or null when it looks like a person. */
export function labelBot(userAgent: string | undefined): string | null {
  if (!userAgent) return null;
  for (const rule of BOT_RULES) {
    if (rule.pattern.test(userAgent)) return rule.name;
  }
  return null;
}
