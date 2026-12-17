import type { Db } from '../db/client.js';
import type { HealthResult } from '../health/types.js';

export const TARGET_REPOINTED = 'target_repointed';

export interface TargetRepointedEvent {
  linkId: number;
  userId: number;
  oldTargetId: number | null;
  newTargetId: number;
  oldVersion: number | null;
  newVersion: number;
  health: HealthResult;
}

/**
 * Appends one audit row. The payload is the actor-facing record of what
 * changed, so it keeps both target ids and the health outcome that allowed it.
 */
export function recordTargetRepointed(db: Db, event: TargetRepointedEvent): number {
  const payload = JSON.stringify({
    oldTargetId: event.oldTargetId,
    newTargetId: event.newTargetId,
    oldVersion: event.oldVersion,
    newVersion: event.newVersion,
    health: event.health,
  });
  const row = db
    .prepare(
      'INSERT INTO events (link_id, user_id, type, payload_json) VALUES (?, ?, ?, ?) RETURNING id',
    )
    .get(event.linkId, event.userId, TARGET_REPOINTED, payload) as { id: number };
  return row.id;
}
