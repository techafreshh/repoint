import { z } from 'zod';
import type { Db } from '../db/client.js';
import type { HealthResult } from '../health/types.js';

export const TARGET_REPOINTED = 'target_repointed';
export const ADMIN_RESET_REPOINTS = 'admin_reset_repoints';
export const ADMIN_RESET_LIMIT = 'admin_reset_limit';

export interface TargetRepointedEvent {
  linkId: number;
  userId: number;
  oldTargetId: number | null;
  newTargetId: number;
  oldVersion: number | null;
  newVersion: number;
  health: HealthResult;
}

export interface TargetRepointEventRow {
  id: number;
  userId: number | null;
  actorLogin: string | null;
  oldVersion: number | null;
  newVersion: number | null;
  healthStatus: string | null;
  healthDetail: string | null;
  createdAt: string;
}

// Payloads are historical records: a malformed or older row must degrade to
// "no transition" on the detail page, never take the page down.
const repointPayload = z.object({
  oldVersion: z.number().int().nullable().optional(),
  newVersion: z.number().int().optional(),
  health: z.object({ status: z.string(), detail: z.string() }).optional(),
});

interface RepointEventDbRow {
  id: number;
  userId: number | null;
  actorLogin: string | null;
  payloadJson: string;
  createdAt: string;
}

interface AuditEvent {
  linkId: number | null;
  userId: number | null;
  type: string;
  payload: Record<string, unknown>;
}

/** Every recorder appends through this one shape, so audit rows stay uniform. */
function insertEvent(db: Db, event: AuditEvent): number {
  const row = db
    .prepare(
      'INSERT INTO events (link_id, user_id, type, payload_json) VALUES (?, ?, ?, ?) RETURNING id',
    )
    .get(event.linkId, event.userId, event.type, JSON.stringify(event.payload)) as { id: number };
  return row.id;
}

/**
 * Appends one audit row. The payload is the actor-facing record of what
 * changed, so it keeps both target ids and the health outcome that allowed it.
 */
export function recordTargetRepointed(db: Db, event: TargetRepointedEvent): number {
  return insertEvent(db, {
    linkId: event.linkId,
    userId: event.userId,
    type: TARGET_REPOINTED,
    payload: {
      oldTargetId: event.oldTargetId,
      newTargetId: event.newTargetId,
      oldVersion: event.oldVersion,
      newVersion: event.newVersion,
      health: event.health,
    },
  });
}

export interface AdminResetRepointsEvent {
  linkId: number;
  userId: number;
  slug: string;
  previousRepointCount: number;
}

/** The affected account is the event's user; the CLI has no separate actor. */
export function recordAdminResetRepoints(db: Db, event: AdminResetRepointsEvent): number {
  return insertEvent(db, {
    linkId: event.linkId,
    userId: event.userId,
    type: ADMIN_RESET_REPOINTS,
    payload: { slug: event.slug, previousRepointCount: event.previousRepointCount },
  });
}

export interface AdminResetLimitEvent {
  userId: number;
  login: string;
  previousOverride: number | null;
  newOverride: number;
  activeLinks: number;
}

export function recordAdminResetLimit(db: Db, event: AdminResetLimitEvent): number {
  return insertEvent(db, {
    linkId: null,
    userId: event.userId,
    type: ADMIN_RESET_LIMIT,
    payload: {
      login: event.login,
      previousOverride: event.previousOverride,
      newOverride: event.newOverride,
      activeLinks: event.activeLinks,
    },
  });
}

/** Repoint audit rows for one link, oldest first, with the acting account. */
export function listTargetRepointedEvents(db: Db, linkId: number): TargetRepointEventRow[] {
  const rows = db
    .prepare(
      `SELECT e.id, e.user_id AS userId, u.login AS actorLogin,
              e.payload_json AS payloadJson, e.created_at AS createdAt
       FROM events e
       LEFT JOIN users u ON u.id = e.user_id
       WHERE e.link_id = ? AND e.type = ?
       ORDER BY e.id ASC`,
    )
    .all(linkId, TARGET_REPOINTED) as RepointEventDbRow[];

  return rows.map((row) => {
    let payload: z.infer<typeof repointPayload> | null = null;
    try {
      const parsed = repointPayload.safeParse(JSON.parse(row.payloadJson));
      payload = parsed.success ? parsed.data : null;
    } catch {
      payload = null;
    }
    return {
      id: row.id,
      userId: row.userId,
      actorLogin: row.actorLogin,
      oldVersion: payload?.oldVersion ?? null,
      newVersion: payload?.newVersion ?? null,
      healthStatus: payload?.health?.status ?? null,
      healthDetail: payload?.health?.detail ?? null,
      createdAt: row.createdAt,
    };
  });
}
