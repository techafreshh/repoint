import type { Db } from '../db/client.js';
import { recordTargetRepointed } from '../events/audit.js';
import { checkTarget } from '../health/checker.js';
import type { CheckFn, HealthResult, HealthStatus } from '../health/types.js';
import { isExpired } from './expiry.js';
import { canRepoint, planForUser, repointAllowance } from './limits.js';
import {
  findLinkTargetState,
  insertTargetVersion,
  isSameTarget,
  nextTargetVersion,
  type LinkTargetState,
} from './targets.js';

export interface RepointedLink {
  slug: string;
  shortUrl: string;
  activeTarget: { version: number; url: string; health: HealthStatus };
  /** null when the account's plan has no repoint cap. */
  repointsRemaining: number | null;
}

export type RepointOutcome =
  | { status: 'ok'; link: RepointedLink }
  | { status: 'not_found' }
  | { status: 'forbidden' }
  | { status: 'link_expired' }
  | { status: 'no_op' }
  | { status: 'repoint_limit' }
  | { status: 'health_warning'; health: HealthResult };

export interface RepointInput {
  slug: string;
  userId: number;
  targetUrl: string;
  confirmWarning: boolean;
  repointLimit: number;
  baseUrl: string;
  /** Test seam; production uses the real checker. */
  check?: CheckFn;
}

interface CheckedRepointInput extends RepointInput {
  health: HealthResult;
}

/**
 * The repoint use case: cheap pre-checks, one awaited health probe, then a
 * synchronous transaction that re-checks and swaps. The pre-check avoids a
 * network call for requests that can never succeed; the transaction re-check
 * closes the race window the await opens.
 */
export async function repointLink(db: Db, input: RepointInput): Promise<RepointOutcome> {
  const state = findLinkTargetState(db, input.slug);
  if (!state) return { status: 'not_found' };
  if (state.userId !== input.userId) return { status: 'forbidden' };
  // Expiry precedes the no-op and the limit: an expired link answers
  // link_expired whatever the requested target or remaining allowance is.
  if (isExpired(state.expiresAt)) return { status: 'link_expired' };
  // Ownership precedes the no-op so a stranger cannot probe the current target.
  if (isSameTarget(state.activeTargetUrl, input.targetUrl)) return { status: 'no_op' };
  if (!limitAllows(db, state, input)) return { status: 'repoint_limit' };

  const health = await (input.check ?? checkTarget)(input.targetUrl);
  if (health.status !== 'ok' && !input.confirmWarning) {
    return { status: 'health_warning', health };
  }

  return applyRepoint(db, { ...input, health });
}

function limitAllows(db: Db, state: LinkTargetState, input: RepointInput): boolean {
  return canRepoint(db, {
    userId: state.userId,
    repointCount: state.repointCount,
    repointLimit: input.repointLimit,
  });
}

/**
 * One transaction: append the version, flip the active pointer, count the
 * swap, record the event. Any failure rolls all four back, so a link never
 * points at a half-written version. Never awaits: better-sqlite3 transactions
 * are synchronous and must not hold the write lock across network I/O.
 */
function applyRepoint(db: Db, input: CheckedRepointInput): RepointOutcome {
  const swap = db.transaction((): RepointOutcome => {
    const state = findLinkTargetState(db, input.slug);
    if (!state) return { status: 'not_found' };
    if (state.userId !== input.userId) return { status: 'forbidden' };
    // Re-checked here because the awaited probe above may outlive the expiry.
    if (isExpired(state.expiresAt)) return { status: 'link_expired' };
    if (isSameTarget(state.activeTargetUrl, input.targetUrl)) return { status: 'no_op' };
    if (!limitAllows(db, state, input)) return { status: 'repoint_limit' };

    const version = nextTargetVersion(db, state.linkId);
    const target = insertTargetVersion(db, {
      linkId: state.linkId,
      version,
      targetUrl: input.targetUrl,
      createdBy: input.userId,
      health: input.health,
      checkedAt: new Date().toISOString(),
    });
    const updated = db
      .prepare('UPDATE links SET active_target_id = ?, repoint_count = repoint_count + 1 WHERE id = ?')
      .run(target.id, state.linkId);
    if (updated.changes !== 1) throw new Error(`repoint: link ${state.linkId} disappeared mid-swap`);

    recordTargetRepointed(db, {
      linkId: state.linkId,
      userId: input.userId,
      oldTargetId: state.activeTargetId,
      newTargetId: target.id,
      oldVersion: state.activeVersion,
      newVersion: target.version,
      health: input.health,
    });

    return {
      status: 'ok',
      link: {
        slug: state.slug,
        shortUrl: `${input.baseUrl}/${state.slug}`,
        activeTarget: {
          version: target.version,
          url: input.targetUrl,
          health: input.health.status,
        },
        repointsRemaining: repointAllowance(
          planForUser(db, input.userId),
          state.repointCount + 1,
          input.repointLimit,
        ).remaining,
      },
    };
  });
  return swap();
}
