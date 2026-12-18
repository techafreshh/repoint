import type { Db } from '../db/client.js';

export class FreeLinkLimitError extends Error {
  constructor() {
    super('The free plan allows one active link');
    this.name = 'FreeLinkLimitError';
  }
}

interface PlanRow {
  plan: string;
}

export function planForUser(db: Db, userId: number): string {
  const row = db.prepare('SELECT plan FROM users WHERE id = ?').get(userId) as PlanRow | undefined;
  return row?.plan ?? 'free';
}

/** Soft-deleted links do not occupy a slot; expired links still do until the
 * expiry lifecycle is defined by its own issue. */
export function activeLinkCount(db: Db, userId: number): number {
  const row = db
    .prepare('SELECT COUNT(*) AS count FROM links WHERE user_id = ? AND deleted_at IS NULL')
    .get(userId) as { count: number };
  return row.count;
}

interface OverrideRow {
  override: number | null;
}

/** Sentinel stored in users.link_limit_override meaning "no active-link cap". */
export const UNLIMITED_LINK_OVERRIDE = -1;

/** Operator-set override for one account; null means the plan default applies. */
export function linkLimitOverride(db: Db, userId: number): number | null {
  const row = db
    .prepare('SELECT link_limit_override AS override FROM users WHERE id = ?')
    .get(userId) as OverrideRow | undefined;
  return row?.override ?? null;
}

/** The cap creation enforces: the operator override when present, else the plan limit. */
export function effectiveLinkLimit(db: Db, userId: number, freeLinkLimit: number): number {
  return linkLimitOverride(db, userId) ?? freeLinkLimit;
}

export interface LimitCheck {
  userId: number;
  freeLinkLimit: number;
}

export function assertCanCreateLink(db: Db, check: LimitCheck): void {
  if (planForUser(db, check.userId) !== 'free') return;
  const limit = effectiveLinkLimit(db, check.userId, check.freeLinkLimit);
  if (limit === UNLIMITED_LINK_OVERRIDE) return;
  if (activeLinkCount(db, check.userId) >= limit) throw new FreeLinkLimitError();
}

export interface RepointLimitCheck {
  userId: number;
  repointCount: number;
  repointLimit: number;
}

/** Creation never counts against the repoint allowance; only swaps do. */
export function canRepoint(db: Db, check: RepointLimitCheck): boolean {
  if (planForUser(db, check.userId) !== 'free') return true;
  return check.repointCount < check.repointLimit;
}
