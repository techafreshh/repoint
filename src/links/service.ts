import type { Db } from '../db/client.js';

export class SlugTakenError extends Error {
  constructor(slug: string) {
    super(`Slug "${slug}" is already taken`);
    this.name = 'SlugTakenError';
  }
}

export interface ActiveTarget {
  version: number;
  url: string;
}

export interface CreatedLink {
  slug: string;
  shortUrl: string;
  activeTarget: ActiveTarget;
  repointsRemaining: number;
}

export interface LinkSummary {
  slug: string;
  targetUrl: string | null;
  version: number | null;
  repointCount: number;
  repointsRemaining: number;
  createdAt: string;
}

export interface CreateLinkInput {
  userId: number;
  slug: string;
  targetUrl: string;
  baseUrl: string;
  repointLimit: number;
}

interface LinkRow {
  slug: string;
  targetUrl: string | null;
  version: number | null;
  repointCount: number;
  createdAt: string;
}

/**
 * Inserts the link, its first immutable target version and the active pointer
 * in one transaction, so a link can never exist without a target.
 */
export function createLink(db: Db, input: CreateLinkInput): CreatedLink {
  const create = db.transaction(() => {
    const existing = db.prepare('SELECT id FROM links WHERE slug = ?').get(input.slug);
    if (existing) throw new SlugTakenError(input.slug);

    const link = db
      .prepare('INSERT INTO links (user_id, slug) VALUES (?, ?) RETURNING id')
      .get(input.userId, input.slug) as { id: number };
    const target = db
      .prepare(
        'INSERT INTO link_targets (link_id, version, target_url, created_by) VALUES (?, 1, ?, ?) RETURNING id',
      )
      .get(link.id, input.targetUrl, input.userId) as { id: number };
    db.prepare('UPDATE links SET active_target_id = ? WHERE id = ?').run(target.id, link.id);
    return link.id;
  });

  create();

  return {
    slug: input.slug,
    shortUrl: `${input.baseUrl}/${input.slug}`,
    activeTarget: { version: 1, url: input.targetUrl },
    repointsRemaining: input.repointLimit,
  };
}

export function listLinks(db: Db, userId: number, repointLimit: number): LinkSummary[] {
  const rows = db
    .prepare(
      `SELECT l.slug, l.repoint_count AS repointCount, l.created_at AS createdAt,
              t.version, t.target_url AS targetUrl
       FROM links l
       LEFT JOIN link_targets t ON t.id = l.active_target_id
       WHERE l.user_id = ? AND l.deleted_at IS NULL
       ORDER BY l.created_at DESC, l.id DESC`,
    )
    .all(userId) as LinkRow[];

  return rows.map((row) => ({
    slug: row.slug,
    targetUrl: row.targetUrl,
    version: row.version,
    repointCount: row.repointCount,
    repointsRemaining: Math.max(0, repointLimit - row.repointCount),
    createdAt: row.createdAt,
  }));
}
