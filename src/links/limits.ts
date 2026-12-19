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

/** Only the free plan is capped by default; every other plan is unlimited. */
export function isUnlimitedPlan(plan: string): boolean {
  return plan !== 'free';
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

/** The cap creation enforces: the operator override when present, else the
 * plan default - the configured free limit on the free plan, no cap on any
 * other plan. */
export function effectiveLinkLimit(db: Db, userId: number, freeLinkLimit: number): number {
  const override = linkLimitOverride(db, userId);
  if (override !== null) return override;
  return isUnlimitedPlan(planForUser(db, userId)) ? UNLIMITED_LINK_OVERRIDE : freeLinkLimit;
}

export interface LimitCheck {
  userId: number;
  freeLinkLimit: number;
}

export function assertCanCreateLink(db: Db, check: LimitCheck): void {
  const limit = effectiveLinkLimit(db, check.userId, check.freeLinkLimit);
  if (limit === UNLIMITED_LINK_OVERRIDE) return;
  if (activeLinkCount(db, check.userId) >= limit) throw new FreeLinkLimitError();
}

export interface RepointLimitCheck {
  userId: number;
  repointCount: number;
  repointLimit: number;
}

export interface RepointAllowance {
  /** False only when a capped plan has spent its allowance. */
  allowed: boolean;
  /**
   * Repoints left to show; null when the plan has no repoint cap. Null rather
   * than a -1 sentinel (unlike UNLIMITED_LINK_OVERRIDE): the override is an
   * operator-only integer column, while this value reaches the JSON API and the
   * dashboard, where a magic number would have to be remembered or rendered.
   */
  remaining: number | null;
}

/**
 * The single plan rule behind both "may this account repoint?" and "how many
 * are left to show?", so the API and every dashboard surface agree.
 */
export function repointAllowance(
  plan: string,
  repointCount: number,
  repointLimit: number,
): RepointAllowance {
  if (isUnlimitedPlan(plan)) return { allowed: true, remaining: null };
  return {
    allowed: repointCount < repointLimit,
    remaining: Math.max(0, repointLimit - repointCount),
  };
}

/** Creation never counts against the repoint allowance; only swaps do. */
export function canRepoint(db: Db, check: RepointLimitCheck): boolean {
  return repointAllowance(planForUser(db, check.userId), check.repointCount, check.repointLimit)
    .allowed;
}
