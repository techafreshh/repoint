import type { Db } from '../db/client.js';
import { recordAdminResetLimit, recordAdminResetRepoints } from '../events/audit.js';
import { activeLinkCount, UNLIMITED_LINK_OVERRIDE } from './limits.js';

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

export interface LoginCandidate {
  id: number;
  login: string;
}

export type AmbiguousLoginOutcome = {
  status: 'ambiguous_login';
  login: string;
  candidates: LoginCandidate[];
};

type LoginResolution =
  | { status: 'resolved'; user: LoginCandidate }
  | { status: 'unknown' }
  | { status: 'ambiguous'; login: string; candidates: LoginCandidate[] };

/**
 * GitHub logins are mutable and case-insensitive, so a reassignment can leave
 * two local rows sharing one. Never pick one silently: the lowest-id row used
 * to win, which made an operator reset target the wrong account. users.login
 * therefore has no UNIQUE constraint; a sign-in must still be able to claim a
 * login a stale row has not released yet.
 */
function resolveLogin(db: Db, login: string): LoginResolution {
  const rows = db
    .prepare('SELECT id, login FROM users WHERE login = ? COLLATE NOCASE ORDER BY id')
    .all(login) as LoginCandidate[];
  const [first, ...rest] = rows;
  if (first === undefined) return { status: 'unknown' };
  if (rest.length > 0) return { status: 'ambiguous', login, candidates: rows };
  return { status: 'resolved', user: first };
}

export type ListLinksForAdminOutcome =
  | { status: 'ok'; links: AdminLinkRow[] }
  | { status: 'unknown_login' }
  | AmbiguousLoginOutcome;

export interface ListLinksForAdminInput {
  userLogin?: string;
}

/**
 * Every link, soft-deleted ones included, because deleted_at is part of what
 * support needs to see. Ordered by insertion so output is stable across runs.
 */
export function listLinksForAdmin(
  db: Db,
  input: ListLinksForAdminInput = {},
): ListLinksForAdminOutcome {
  let userId: number | null = null;
  if (input.userLogin !== undefined) {
    const resolution = resolveLogin(db, input.userLogin);
    if (resolution.status === 'unknown') return { status: 'unknown_login' };
    if (resolution.status === 'ambiguous') {
      return {
        status: 'ambiguous_login',
        login: resolution.login,
        candidates: resolution.candidates,
      };
    }
    userId = resolution.user.id;
  }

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
  | { status: 'unknown_login' }
  | AmbiguousLoginOutcome;

interface LimitUserRow {
  id: number;
  login: string;
  override: number | null;
}

/**
 * Grants unlimited active links. "Clears the limit" must survive the next
 * create, so it is the unlimited sentinel, not a one-slot bump; no link is
 * touched or soft-deleted and users.plan stays as it is. The recorded
 * activeLinks snapshot is the plan-slot count creation enforces (soft-deleted
 * and expired links excluded), not a raw row count.
 */
export function resetLinkLimit(db: Db, login: string): ResetLinkLimitOutcome {
  const reset = db.transaction((): ResetLinkLimitOutcome => {
    const resolution = resolveLogin(db, login);
    if (resolution.status === 'unknown') return { status: 'unknown_login' };
    if (resolution.status === 'ambiguous') {
      return {
        status: 'ambiguous_login',
        login: resolution.login,
        candidates: resolution.candidates,
      };
    }
    const user = db
      .prepare('SELECT id, login, link_limit_override AS override FROM users WHERE id = ?')
      .get(resolution.user.id) as LimitUserRow;

    const activeLinks = activeLinkCount(db, user.id);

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
