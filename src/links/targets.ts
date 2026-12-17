import type { Db } from '../db/client.js';
import type { HealthResult } from '../health/types.js';

export interface LinkTargetState {
  linkId: number;
  userId: number;
  slug: string;
  repointCount: number;
  activeTargetId: number | null;
  activeVersion: number | null;
  activeTargetUrl: string | null;
}

export interface InsertTargetVersionInput {
  linkId: number;
  version: number;
  targetUrl: string;
  createdBy: number;
  health: HealthResult;
  checkedAt: string;
}

export interface InsertedTarget {
  id: number;
  version: number;
}

interface LinkTargetRow {
  linkId: number;
  userId: number;
  slug: string;
  repointCount: number;
  activeTargetId: number | null;
  activeVersion: number | null;
  activeTargetUrl: string | null;
}

/** Current link and active-target state for one live (not soft-deleted) slug. */
export function findLinkTargetState(db: Db, slug: string): LinkTargetState | undefined {
  return db
    .prepare(
      `SELECT l.id AS linkId, l.user_id AS userId, l.slug,
              l.repoint_count AS repointCount, l.active_target_id AS activeTargetId,
              t.version AS activeVersion, t.target_url AS activeTargetUrl
       FROM links l
       LEFT JOIN link_targets t ON t.id = l.active_target_id
       WHERE l.slug = ? AND l.deleted_at IS NULL`,
    )
    .get(slug) as LinkTargetRow | undefined;
}

/**
 * The next version is MAX + 1, never active + 1: a concurrent repoint may have
 * appended a version since the caller read the active target.
 */
export function nextTargetVersion(db: Db, linkId: number): number {
  const row = db
    .prepare('SELECT COALESCE(MAX(version), 0) + 1 AS version FROM link_targets WHERE link_id = ?')
    .get(linkId) as { version: number };
  return row.version;
}

/** Appends one immutable target version; existing rows are never updated. */
export function insertTargetVersion(db: Db, input: InsertTargetVersionInput): InsertedTarget {
  return db
    .prepare(
      `INSERT INTO link_targets
         (link_id, version, target_url, created_by, health_status, health_detail, health_checked_at)
       VALUES (?, ?, ?, ?, ?, ?, ?)
       RETURNING id, version`,
    )
    .get(
      input.linkId,
      input.version,
      input.targetUrl,
      input.createdBy,
      input.health.status,
      input.health.detail,
      input.checkedAt,
    ) as InsertedTarget;
}

/**
 * Compares serialized URLs, normalizing once more so differently-cased hosts
 * or default ports still count as the same target. A missing active target is
 * never a match.
 */
export function isSameTarget(current: string | null, next: string): boolean {
  if (current === null) return false;
  if (current === next) return true;
  try {
    return new URL(current).href === new URL(next).href;
  } catch {
    return false;
  }
}
