/**
 * Canonical hit-category predicates shared by every analytics reader.
 *
 * The three categories partition the raw log, bot first: a bot that repeats
 * inside the dedupe window is a bot hit, never a duplicate. Consumers
 * interpolate these into SQL over `hits`; no other module re-derives them.
 */
export const BOT_HIT_SQL = 'bot_name IS NOT NULL';
export const HUMAN_HIT_SQL = 'bot_name IS NULL AND is_duplicate = 0';
export const DUPLICATE_HIT_SQL = 'bot_name IS NULL AND is_duplicate = 1';
