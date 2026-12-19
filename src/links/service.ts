import type { Db } from '../db/client.js';
import { checkTarget } from '../health/checker.js';
import { storeHealthResult } from '../health/store.js';
import type { CheckFn } from '../health/types.js';
import { HUMAN_HIT_SQL } from '../hits/metrics.js';
import { assertCanCreateLink, planForUser, repointAllowance } from './limits.js';
import { generateSlug } from './slug.js';

const MAX_GENERATED_SLUG_ATTEMPTS = 5;
// Creation is the first action and must stay responsive; the daily re-check
// still uses the checker's longer default for targets that are merely slow.
const INITIAL_TARGET_CHECK_TIMEOUT_MS = 5_000;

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
  /** null when the account's plan has no repoint cap. */
  repointsRemaining: number | null;
}

export interface LinkSummary {
  slug: string;
  targetUrl: string | null;
  version: number | null;
  healthStatus: string | null;
  repointCount: number;
  /** null when the account's plan has no repoint cap. */
  repointsRemaining: number | null;
  humanClicks: number;
  createdAt: string;
  expiresAt: string | null;
}

export interface CreateLinkInput {
  userId: number;
  /** Absent means "generate a random slug and retry on collision". */
  slug?: string;
  targetUrl: string;
  expiresAt: string | null;
  baseUrl: string;
  repointLimit: number;
  freeLinkLimit: number;
  /** Test seam; production uses the real checker. */
  check?: CheckFn;
}

interface InsertedLink {
  link: CreatedLink;
  targetId: number;
}

interface LinkRow {
  slug: string;
  targetUrl: string | null;
  version: number | null;
  healthStatus: string | null;
  repointCount: number;
  humanClicks: number;
  createdAt: string;
  expiresAt: string | null;
}

function isUniqueViolation(error: unknown): boolean {
  if (!(error instanceof Error) || !('code' in error)) return false;
  const code = (error as { code: unknown }).code;
  return typeof code === 'string' && code.startsWith('SQLITE_CONSTRAINT_UNIQUE');
}

/**
 * Inserts the link, its first immutable target version and the active pointer
 * in one transaction, so a link can never exist without a target. The slug
 * pre-check is NOCASE because legacy rows may hold mixed case even though new
 * slugs are stored lowercase; the unique index remains the final authority.
 */
function insertLink(db: Db, input: CreateLinkInput): InsertedLink {
  const insert = db.transaction((slug: string): number => {
    const existing = db
      .prepare('SELECT id FROM links WHERE slug = ? COLLATE NOCASE')
      .get(slug);
    if (existing) throw new SlugTakenError(slug);

    // Checked after the duplicate: a taken slug always reports slug_taken,
    // even when this account has no free slot left.
    assertCanCreateLink(db, { userId: input.userId, freeLinkLimit: input.freeLinkLimit });

    let link: { id: number };
    try {
      link = db
        .prepare('INSERT INTO links (user_id, slug, expires_at) VALUES (?, ?, ?) RETURNING id')
        .get(input.userId, slug, input.expiresAt) as { id: number };
    } catch (error) {
      if (isUniqueViolation(error)) throw new SlugTakenError(slug);
      throw error;
    }
    const target = db
      .prepare(
        'INSERT INTO link_targets (link_id, version, target_url, created_by) VALUES (?, 1, ?, ?) RETURNING id',
      )
      .get(link.id, input.targetUrl, input.userId) as { id: number };
    db.prepare('UPDATE links SET active_target_id = ? WHERE id = ?').run(target.id, link.id);
    return target.id;
  });

  // A generated collision is invisible to the caller, so retry it; an
  // explicit slug is reported as taken on the first attempt.
  for (let attempt = 1; ; attempt += 1) {
    const slug = input.slug ?? generateSlug();
    try {
      const targetId = insert(slug);
      return {
        link: {
          slug,
          shortUrl: `${input.baseUrl}/${slug}`,
          activeTarget: { version: 1, url: input.targetUrl },
          repointsRemaining: repointAllowance(planForUser(db, input.userId), 0, input.repointLimit)
            .remaining,
        },
        targetId,
      };
    } catch (error) {
      const retryable =
        input.slug === undefined &&
        error instanceof SlugTakenError &&
        attempt < MAX_GENERATED_SLUG_ATTEMPTS;
      if (!retryable) throw error;
    }
  }
}

/**
 * Creates the link, then records one real health outcome for its first target.
 * The probe runs after the insert commits so a slow target never holds the
 * write lock, and its outcome never gates the create: warn and error are
 * stored and rendered like any other state.
 */
export async function createLink(db: Db, input: CreateLinkInput): Promise<CreatedLink> {
  const { link, targetId } = insertLink(db, input);
  const health = await (input.check ?? checkTarget)(input.targetUrl, {
    timeoutMs: INITIAL_TARGET_CHECK_TIMEOUT_MS,
  });
  storeHealthResult(db, targetId, health);
  return link;
}

export function listLinks(db: Db, userId: number, repointLimit: number): LinkSummary[] {
  const plan = planForUser(db, userId);
  const rows = db
    .prepare(
      `SELECT l.slug, l.repoint_count AS repointCount, l.created_at AS createdAt,
              l.expires_at AS expiresAt,
              t.version, t.target_url AS targetUrl, t.health_status AS healthStatus,
              (SELECT COUNT(*) FROM hits h
                WHERE h.link_id = l.id AND ${HUMAN_HIT_SQL}) AS humanClicks
       FROM links l
       LEFT JOIN link_targets t ON t.id = l.active_target_id
       WHERE l.user_id = ? AND l.deleted_at IS NULL
       ORDER BY l.created_at DESC, l.id DESC`,
    )
    .all(userId) as LinkRow[];

  // Human clicks follow PRD 7.7: raw hits minus bot-classified and duplicate
  // rows, never a pre-aggregated counter that could drift from the log.
  return rows.map((row) => ({
    slug: row.slug,
    targetUrl: row.targetUrl,
    version: row.version,
    healthStatus: row.healthStatus,
    repointCount: row.repointCount,
    repointsRemaining: repointAllowance(plan, row.repointCount, repointLimit).remaining,
    humanClicks: row.humanClicks,
    createdAt: row.createdAt,
    expiresAt: row.expiresAt,
  }));
}
