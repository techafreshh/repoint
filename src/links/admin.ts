import type { Db } from '../db/client.js';
import { recordAdminResetLimit, recordAdminResetRepoints } from '../events/audit.js';
import { UNLIMITED_LINK_OVERRIDE } from './limits.js';

// Operator-only use cases behind scripts/admin.ts. Nothing here is reachable
// from an HTTP route: the per-user override must never surface in the web UI.

export interface AdminLinkRow {
  slug: string;
  owner: string;
  targetUrl: string | null;
  repointCount: number;
  deletedAt: string | null;
  expiresAt: string | null;
}

export type ListLinksForAdminOutcome =
  | { status: 'ok'; links: AdminLinkRow[] }
  | { status: 'unknown_login' };

export interface ListLinksForAdminInput {
  userLogin?: string;
}

interface UserIdRow {
  id: number;
}

/** GitHub logins are case-insensitive; the lowest id wins if duplicates exist. */
function findUserIdByLogin(db: Db, login: string): number | undefined {
  const row = db
    .prepare('SELECT id FROM users WHERE login = ? COLLATE NOCASE ORDER BY id LIMIT 1')
    .get(login) as UserIdRow | undefined;
  return row?.id;
}

/**
 * Every link, soft-deleted ones included, because deleted_at is part of what
 * support needs to see. Ordered by insertion so output is stable across runs.
 */
export function listLinksForAdmin(
  db: Db,
  input: ListLinksForAdminInput = {},
): ListLinksForAdminOutcome {
  const userId = input.userLogin === undefined ? null : findUserIdByLogin(db, input.userLogin);
  if (input.userLogin !== undefined && userId === undefined) return { status: 'unknown_login' };

  const rows = db
    .prepare(
      `SELECT l.slug, u.login AS owner, t.target_url AS targetUrl,
              l.repoint_count AS repointCount, l.deleted_at AS deletedAt,
              l.expires_at AS expiresAt
       FROM links l
       JOIN users u ON u.id = l.user_id
       LEFT JOIN link_targets t ON t.id = l.active_target_id
       WHERE (? IS NULL OR l.user_id = ?)
       ORDER BY l.id`,
    )
    .all(userId, userId) as AdminLinkRow[];
  return { status: 'ok', links: rows };
}

export type ResetRepointsOutcome =
  | { status: 'ok'; slug: string; previousRepointCount: number }
  | { status: 'unknown_slug' };

interface ResetLinkRow {
  id: number;
  userId: number;
  slug: string;
  repointCount: number;
}

/**
 * The update and its audit event share one transaction, so a link can never
 * show a reset count without the event that explains it.
 */
export function resetRepoints(db: Db, slug: string): ResetRepointsOutcome {
  const reset = db.transaction((): ResetRepointsOutcome => {
    const link = db
      .prepare(
        `SELECT id, user_id AS userId, slug, repoint_count AS repointCount
         FROM links WHERE slug = ? COLLATE NOCASE ORDER BY id LIMIT 1`,
      )
      .get(slug) as ResetLinkRow | undefined;
    if (!link) return { status: 'unknown_slug' };

    db.prepare('UPDATE links SET repoint_count = 0 WHERE id = ?').run(link.id);
    recordAdminResetRepoints(db, {
      linkId: link.id,
      userId: link.userId,
      slug: link.slug,
      previousRepointCount: link.repointCount,
    });
    return { status: 'ok', slug: link.slug, previousRepointCount: link.repointCount };
  });
  return reset();
}

export type ResetLinkLimitOutcome =
  | {
      status: 'ok';
      login: string;
      previousOverride: number | null;
      newOverride: number;
      activeLinks: number;
    }
  | { status: 'unknown_login' };

interface LimitUserRow {
  id: number;
  login: string;
  override: number | null;
}

/**
 * Grants unlimited active links. "Clears the limit" must survive the next
 * create, so it is the unlimited sentinel, not a one-slot bump; no link is
 * touched or soft-deleted and users.plan stays as it is.
 */
export function resetLinkLimit(db: Db, login: string): ResetLinkLimitOutcome {
  const reset = db.transaction((): ResetLinkLimitOutcome => {
    const user = db
      .prepare(
        `SELECT id, login, link_limit_override AS override FROM users
         WHERE login = ? COLLATE NOCASE ORDER BY id LIMIT 1`,
      )
      .get(login) as LimitUserRow | undefined;
    if (!user) return { status: 'unknown_login' };

    const { count: activeLinks } = db
      .prepare('SELECT COUNT(*) AS count FROM links WHERE user_id = ? AND deleted_at IS NULL')
      .get(user.id) as { count: number };

    db.prepare('UPDATE users SET link_limit_override = ? WHERE id = ?').run(
      UNLIMITED_LINK_OVERRIDE,
      user.id,
    );
    recordAdminResetLimit(db, {
      userId: user.id,
      login: user.login,
      previousOverride: user.override,
      newOverride: UNLIMITED_LINK_OVERRIDE,
      activeLinks,
    });
    return {
      status: 'ok',
      login: user.login,
      previousOverride: user.override,
      newOverride: UNLIMITED_LINK_OVERRIDE,
      activeLinks,
    };
  });
  return reset();
}
