import type { TargetRepointEventRow } from '../../events/audit.js';
import type { LinkDetail } from '../../links/detail.js';
import { expiryState, isExpired } from '../../links/expiry.js';
import type { LinkSummary } from '../../links/service.js';
import type { TargetHistoryRow } from '../../links/targets.js';

export type HealthBadge = 'ok' | 'warn' | 'error' | 'unknown';

export type ExpiryBadgeState = 'scheduled' | 'expired';

export interface ExpiryBadgeView {
  state: ExpiryBadgeState;
  label: string;
  badgeClass: string;
}

export interface LinkListItem {
  slug: string;
  detailHref: string;
  versionLabel: string | null;
  /** Full target for the title attribute; the cell truncates it visually. */
  targetUrl: string;
  targetTitle: string;
  health: HealthBadge;
  healthBadgeClass: string;
  repointsLeft: number;
  repointsLabel: string;
  humanClicks: number;
  expiry: ExpiryBadgeView | null;
}

export interface LinksViewModel {
  state: 'empty' | 'ready' | 'error';
  items: LinkListItem[];
  count: number;
}

export interface DetailHistoryItem {
  version: number;
  targetUrl: string;
  health: HealthBadge;
  healthBadgeClass: string;
  healthDetail: string | null;
  actorLabel: string;
  createdAtLabel: string | null;
  /** `v1 → v2` from the audit event; null when the event is missing or unreadable. */
  transitionLabel: string | null;
  isCurrent: boolean;
}

export interface LinkDetailViewModel {
  slug: string;
  shortUrl: string;
  ownerLogin: string;
  currentTargetUrl: string | null;
  currentVersionLabel: string | null;
  health: HealthBadge;
  healthBadgeClass: string;
  healthDetail: string | null;
  repointsLeft: number;
  repointLimit: number;
  repointsLabel: string;
  unlimitedRepoints: boolean;
  lastRepointWarning: boolean;
  limitReached: boolean;
  expiry: ExpiryBadgeView | null;
  expired: boolean;
  repointDisabled: boolean;
  repointDisabledReason: string | null;
  repointSubmitLabel: string;
  createdAtLabel: string | null;
  history: DetailHistoryItem[];
  historyCount: number;
  hasRepoints: boolean;
}

export interface LinkDetailViewModelOptions {
  baseUrl: string;
  repointLimit: number;
}

const BADGE_CLASS: Record<HealthBadge, string> = {
  ok: 'badge badge-ok',
  warn: 'badge badge-warn',
  error: 'badge badge-error',
  unknown: 'badge',
};

// Scheduled is a warning (something will change); expired is muted because it
// is the settled past state, not an error the owner must act on.
const EXPIRY_BADGE_CLASS: Record<ExpiryBadgeState, string> = {
  scheduled: 'badge badge-warn',
  expired: 'badge',
};

/** Anything outside the known health vocabulary is "unknown", never a guess. */
export function healthBadge(status: string | null): HealthBadge {
  return status === 'ok' || status === 'warn' || status === 'error' ? status : 'unknown';
}

/** Null when the link never expires; EJS renders the label, never a raw date. */
export function expiryBadge(
  expiresAt: string | null | undefined,
  now: Date = new Date(),
): ExpiryBadgeView | null {
  const state = expiryState(expiresAt, now);
  if (state === 'none') return null;
  if (state === 'expired') {
    return { state, label: 'Expired', badgeClass: EXPIRY_BADGE_CLASS.expired };
  }
  const timestamp = formatTimestamp(expiresAt ?? null);
  return {
    state,
    label: `Expires ${timestamp ?? expiresAt}`,
    badgeClass: EXPIRY_BADGE_CLASS.scheduled,
  };
}

function toListItem(link: LinkSummary): LinkListItem {
  const health = healthBadge(link.healthStatus);
  return {
    slug: link.slug,
    detailHref: `/links/${encodeURIComponent(link.slug)}`,
    versionLabel: link.version === null ? null : `v${link.version}`,
    targetUrl: link.targetUrl ?? '',
    targetTitle: link.targetUrl ?? 'No active target',
    health,
    healthBadgeClass: BADGE_CLASS[health],
    repointsLeft: link.repointsRemaining,
    repointsLabel: `${link.repointsRemaining} repoints left`,
    humanClicks: link.humanClicks,
    expiry: expiryBadge(link.expiresAt),
  };
}

/** `failed` wins over emptiness: a broken query must not render "No links yet". */
export function toLinksViewModel(links: LinkSummary[], failed = false): LinksViewModel {
  const items = links.map(toListItem);
  return {
    state: failed ? 'error' : items.length === 0 ? 'empty' : 'ready',
    items,
    count: items.length,
  };
}

/** `YYYY-MM-DD HH:mm UTC` for mono metadata; null when absent or unparseable. */
export function formatTimestamp(value: string | null): string | null {
  if (!value) return null;
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return null;
  const pad = (part: number): string => String(part).padStart(2, '0');
  return (
    `${date.getUTCFullYear()}-${pad(date.getUTCMonth() + 1)}-${pad(date.getUTCDate())} ` +
    `${pad(date.getUTCHours())}:${pad(date.getUTCMinutes())} UTC`
  );
}

function eventMap(events: TargetRepointEventRow[]): Map<number, TargetRepointEventRow> {
  const byVersion = new Map<number, TargetRepointEventRow>();
  for (const event of events) {
    if (event.newVersion !== null) byVersion.set(event.newVersion, event);
  }
  return byVersion;
}

function toHistoryItem(
  target: TargetHistoryRow,
  event: TargetRepointEventRow | undefined,
  activeTargetId: number | null,
): DetailHistoryItem {
  const health = healthBadge(target.healthStatus);
  return {
    version: target.version,
    targetUrl: target.targetUrl,
    health,
    healthBadgeClass: BADGE_CLASS[health],
    healthDetail: target.healthDetail,
    // The audit actor owns the swap; the target creator is the fallback for
    // the original version or an event whose user was deleted.
    actorLabel: event?.actorLogin ?? target.creatorLogin ?? 'unknown',
    createdAtLabel: formatTimestamp(target.createdAt),
    transitionLabel:
      event && event.oldVersion !== null ? `v${event.oldVersion} → v${target.version}` : null,
    isCurrent: target.id === activeTargetId,
  };
}

/**
 * Presentation-only join of the link header, its immutable target versions and
 * the repoint audit events. The free plan is the only capped plan, matching
 * src/links/limits.ts.
 */
export function toLinkDetailViewModel(
  detail: LinkDetail,
  options: LinkDetailViewModelOptions,
): LinkDetailViewModel {
  const unlimitedRepoints = detail.ownerPlan !== 'free';
  const repointsLeft = Math.max(0, options.repointLimit - detail.repointCount);
  const limitReached = !unlimitedRepoints && repointsLeft === 0;
  const expired = isExpired(detail.expiresAt);
  const events = eventMap(detail.events);
  const history = detail.targets.map((target) =>
    toHistoryItem(target, events.get(target.version), detail.activeTargetId),
  );
  const health = healthBadge(detail.activeHealthStatus);

  return {
    slug: detail.slug,
    shortUrl: `${options.baseUrl}/${detail.slug}`,
    ownerLogin: detail.ownerLogin,
    currentTargetUrl: detail.activeTargetUrl,
    currentVersionLabel: detail.activeVersion === null ? null : `v${detail.activeVersion}`,
    health,
    healthBadgeClass: BADGE_CLASS[health],
    healthDetail: detail.activeHealthDetail,
    repointsLeft,
    repointLimit: options.repointLimit,
    repointsLabel: unlimitedRepoints
      ? 'Unlimited repoints'
      : `${repointsLeft} of ${options.repointLimit} repoints left`,
    unlimitedRepoints,
    lastRepointWarning: !unlimitedRepoints && repointsLeft === 1,
    limitReached,
    expiry: expiryBadge(detail.expiresAt),
    expired,
    repointDisabled: expired || limitReached,
    repointDisabledReason: expired
      ? 'This link has expired, so its target can no longer be changed.'
      : limitReached
        ? 'The free repoint limit is reached. Upgrading is not available yet.'
        : null,
    repointSubmitLabel: expired
      ? 'Link expired'
      : limitReached
        ? 'Upgrade to repoint more'
        : 'Repoint target',
    createdAtLabel: formatTimestamp(detail.createdAt),
    history,
    historyCount: history.length,
    hasRepoints: detail.targets.length > 1,
  };
}
