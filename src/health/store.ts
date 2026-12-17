import type { Db } from '../db/client.js';
import { checkTarget } from './checker.js';
import type { CheckTargetOptions, HealthResult } from './types.js';

export interface StoredHealthResult extends HealthResult {
  targetId: number;
  checkedAt: string;
}

/**
 * Writes a health outcome onto one immutable target version. Returns false when
 * the target no longer exists, so callers can count a skipped write.
 */
export function storeHealthResult(
  db: Db,
  targetId: number,
  result: HealthResult,
  checkedAt: string = new Date().toISOString(),
): boolean {
  const info = db
    .prepare(
      'UPDATE link_targets SET health_status = ?, health_detail = ?, health_checked_at = ? WHERE id = ?',
    )
    .run(result.status, result.detail, checkedAt, targetId);
  return info.changes > 0;
}

export async function checkAndStoreTarget(
  db: Db,
  targetId: number,
  options: CheckTargetOptions = {},
): Promise<StoredHealthResult | null> {
  const row = db
    .prepare('SELECT target_url AS targetUrl FROM link_targets WHERE id = ?')
    .get(targetId) as { targetUrl: string } | undefined;
  if (!row) return null;

  const result = await checkTarget(row.targetUrl, options);
  const checkedAt = new Date().toISOString();
  storeHealthResult(db, targetId, result, checkedAt);
  return { targetId, ...result, checkedAt };
}
