import type { LinkSummary } from '../../links/service.js';

export type HealthBadge = 'ok' | 'warn' | 'error' | 'unknown';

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
}

export interface LinksViewModel {
  state: 'empty' | 'ready' | 'error';
  items: LinkListItem[];
  count: number;
}

const BADGE_CLASS: Record<HealthBadge, string> = {
  ok: 'badge badge-ok',
  warn: 'badge badge-warn',
  error: 'badge badge-error',
  unknown: 'badge',
};

/** Anything outside the known health vocabulary is "unknown", never a guess. */
export function healthBadge(status: string | null): HealthBadge {
  return status === 'ok' || status === 'warn' || status === 'error' ? status : 'unknown';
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
