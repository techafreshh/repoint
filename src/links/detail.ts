import type { Db } from '../db/client.js';
import {
  listTargetRepointedEvents,
  type TargetRepointEventRow,
} from '../events/audit.js';
import { listTargetVersions, type TargetHistoryRow } from './targets.js';

export interface LinkDetail {
  linkId: number;
  ownerId: number;
  ownerLogin: string;
  ownerPlan: string;
  slug: string;
  repointCount: number;
  createdAt: string;
  expiresAt: string | null;
  activeTargetId: number | null;
  activeVersion: number | null;
  activeTargetUrl: string | null;
  activeHealthStatus: string | null;
  activeHealthDetail: string | null;
  targets: TargetHistoryRow[];
  events: TargetRepointEventRow[];
}

export type LinkDetailOutcome =
  | { status: 'ok'; detail: LinkDetail }
  | { status: 'not_found' }
  | { status: 'forbidden' };

type LinkDetailDbRow = Omit<LinkDetail, 'targets' | 'events'>;

/**
 * Owner-only read model for the link detail page. Existence is checked before
 * ownership so an unknown slug is a 404, and a stranger's target history is
 * never read just to reject the request with 403.
 *
 * The header, target history and audit events are read in one deferred
 * transaction: the header read pins the snapshot, so a repoint committing in
 * between cannot make the summary disagree with the rows below it. Deferred
 * (better-sqlite3's default) is right for a read-only unit of work - it never
 * takes the write lock.
 */
export function loadLinkDetail(db: Db, slug: string, viewerId: number): LinkDetailOutcome {
  const read = db.transaction((): LinkDetailOutcome => {
    const row = db
      .prepare(
        `SELECT l.id AS linkId, l.user_id AS ownerId, u.login AS ownerLogin,
                u.plan AS ownerPlan, l.slug, l.repoint_count AS repointCount,
                l.created_at AS createdAt, l.expires_at AS expiresAt,
                l.active_target_id AS activeTargetId, t.version AS activeVersion,
                t.target_url AS activeTargetUrl, t.health_status AS activeHealthStatus,
                t.health_detail AS activeHealthDetail
         FROM links l
         JOIN users u ON u.id = l.user_id
         LEFT JOIN link_targets t ON t.id = l.active_target_id
         WHERE l.slug = ? COLLATE NOCASE AND l.deleted_at IS NULL`,
      )
      .get(slug) as LinkDetailDbRow | undefined;

    if (!row) return { status: 'not_found' };
    if (row.ownerId !== viewerId) return { status: 'forbidden' };

    return {
      status: 'ok',
      detail: {
        ...row,
        targets: listTargetVersions(db, row.linkId),
        events: listTargetRepointedEvents(db, row.linkId),
      },
    };
  });
  return read();
}
