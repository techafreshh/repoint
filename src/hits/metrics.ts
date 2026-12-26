/**
 * Canonical hit-category predicates shared by every analytics reader.
 *
 * The three categories partition the raw log, bot first: a bot that repeats
 * inside the dedupe window is a bot hit, never a duplicate. A hit is a bot
 * when the device classifier said so OR a named rule matched - curl and
 * headless Chrome are `device_class = 'bot'` with no `bot_name`. A NULL
 * device class (legacy rows) is not a bot.
 *
 * Consumers interpolate these into SQL over `hits`; no other module
 * re-derives them.
 */
export const BOT_HIT_SQL = "(device_class = 'bot' OR bot_name IS NOT NULL)";
export const HUMAN_HIT_SQL =
  "(COALESCE(device_class, '') <> 'bot' AND bot_name IS NULL AND is_duplicate = 0)";
export const DUPLICATE_HIT_SQL =
  "(COALESCE(device_class, '') <> 'bot' AND bot_name IS NULL AND is_duplicate = 1)";

/**
 * The best-effort bot label for one stored hit: the named rule when it
 * matched, `unlabeled` when only the device classifier called it a bot, and
 * `null` for a non-bot row. Serializers use this instead of the raw column so
 * the wire shape agrees with the predicates above.
 */
export function hitBotLabel(deviceClass: string | null, botName: string | null): string | null {
  if (botName !== null) return botName;
  if (deviceClass === 'bot') return 'unlabeled';
  return null;
}
