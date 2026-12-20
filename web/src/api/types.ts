/** Wire types for the JSON API, mirroring the server serializers. */

export type Health = 'ok' | 'warn' | 'error' | 'unknown';
export type AnalyticsKind = 'human' | 'bot' | 'all';

export interface SessionUser {
  id: number;
  login: string;
  name: string | null;
  avatarUrl: string | null;
}

export interface MeResponse {
  user: SessionUser | null;
  csrfToken: string | null;
  devAuth: boolean;
  oauthConfigured: boolean;
}

export interface ApiErrorBody {
  error: string;
  message?: string;
  field?: string;
  [key: string]: unknown;
}

export interface LinkListItem {
  slug: string;
  shortUrl: string;
  targetUrl: string | null;
  version: number | null;
  health: Health;
  repointCount: number;
  repointsRemaining: number | null;
  humanClicks: number;
  createdAt: string;
  expiresAt: string | null;
  expired: boolean;
}

export interface LinksResponse {
  items: LinkListItem[];
  count: number;
}

export interface LinkHistoryItem {
  version: number;
  targetUrl: string;
  health: Health;
  healthDetail: string | null;
  actorLogin: string | null;
  createdAt: string;
  transitionFrom: number | null;
  isCurrent: boolean;
}

export interface LinkDetailResponse {
  link: {
    slug: string;
    shortUrl: string;
    ownerLogin: string;
    createdAt: string;
    expiresAt: string | null;
    expired: boolean;
    target: {
      version: number | null;
      url: string | null;
      health: Health;
      healthDetail: string | null;
    } | null;
    repointsLeft: number | null;
    repointLimit: number | null;
    lastRepointWarning: boolean;
    limitReached: boolean;
    repointDisabled: boolean;
    repointDisabledReason: string | null;
  };
  history: LinkHistoryItem[];
  historyCount: number;
  hasRepoints: boolean;
}

export interface Extent {
  from: string;
  to: string;
  capped: boolean;
}

export interface FiltersJson {
  from: string;
  to: string;
  kind: AnalyticsKind;
  version: number | null;
  active: boolean;
}

export interface AnalyticsBucket {
  start: string;
  human: number;
  bot: number;
  duplicate: number;
  version: number | null;
}

export interface AnalyticsMarker {
  version: number;
  targetUrl: string;
  createdAt: string;
  selected: boolean;
}

export interface AnalyticsResponse {
  filters: FiltersJson;
  extent: Extent;
  versions: number[];
  summary: { human: number; bot: number; duplicate: number };
  unit: 'hour' | 'day';
  rangeCapped: boolean;
  filteredEmpty: boolean;
  hasHits: boolean;
  buckets: AnalyticsBucket[];
  markers: AnalyticsMarker[];
  caveat: string;
}

export interface FilterErrorBody extends ApiErrorBody {
  error: 'invalid_filters';
  field: string;
  message: string;
  extent: Extent;
  versions: number[];
}

export interface RawHitRow {
  ts: string;
  method: string;
  path: string;
  status: number | null;
  device: string | null;
  bot: string | null;
  version: number;
  duplicate: boolean;
  visitorHash: string | null;
}

export interface HitsResponse {
  filters: FiltersJson;
  extent: Extent;
  versions: number[];
  rows: RawHitRow[];
  total: number;
  shown: number;
  truncated: boolean;
  rowLimit: number;
  hasHits: boolean;
  filteredEmpty: boolean;
  exports: { csv: string; json: string };
}

export interface SessionItem {
  id: string;
  current: boolean;
  createdAt: string;
  lastActiveAt: string;
  expiresAt: string;
}

export interface SessionsResponse {
  items: SessionItem[];
  count: number;
  otherCount: number;
}
