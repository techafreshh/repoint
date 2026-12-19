import { z } from 'zod';

export const ANALYTICS_KINDS = ['human', 'bot', 'all'] as const;
export type AnalyticsKind = (typeof ANALYTICS_KINDS)[number];

/** Longest range the chart will bucket; keeps daily buckets readable. */
export const MAX_RANGE_DAYS = 366;

const DAY_MS = 86_400_000;

export interface AnalyticsExtent {
  from: string;
  to: string;
}

export interface AnalyticsFilters {
  from: string;
  to: string;
  kind: AnalyticsKind;
  version: number | null;
  /** True when at least one filter came from the query instead of the defaults. */
  active: boolean;
}

export type AnalyticsFilterField = 'from' | 'to' | 'range' | 'kind' | 'version';

export interface AnalyticsFilterError {
  field: AnalyticsFilterField;
  message: string;
}

export type ParseFiltersResult =
  | { ok: true; filters: AnalyticsFilters }
  | { ok: false; error: AnalyticsFilterError };

export interface ParseFilterOptions {
  extent: AnalyticsExtent;
  versions: number[];
  /** Overrides MAX_RANGE_DAYS; exports have no buckets to keep readable. */
  maxRangeDays?: number;
}

// The issue does not name query parameters, so the canonical names accept the
// obvious aliases rather than failing a link someone typed by hand.
const querySchema = z.object({
  from: z.string().optional(),
  start: z.string().optional(),
  to: z.string().optional(),
  end: z.string().optional(),
  kind: z.string().optional(),
  type: z.string().optional(),
  filter: z.string().optional(),
  version: z.string().optional(),
  target: z.string().optional(),
  stacked: z.string().optional(),
});

type QueryShape = z.infer<typeof querySchema>;

const DATE_ONLY = /^\d{4}-\d{2}-\d{2}$/;
// The dashboard form submits datetime-local values, which carry no zone; the
// product reads UTC everywhere, so an offset-less value means UTC. The fields
// are captured so impossible calendar values can be rejected before Date
// silently rolls them forward.
const DATE_TIME =
  /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})(?::(\d{2})(?:\.\d{1,3})?)?(Z|[+-]\d{2}:\d{2})?$/;

const MESSAGES: Record<AnalyticsFilterField, string> = {
  from: 'From must be a UTC date (YYYY-MM-DD) or an ISO timestamp (UTC unless it carries an offset).',
  to: 'To must be a UTC date (YYYY-MM-DD) or an ISO timestamp (UTC unless it carries an offset).',
  range: 'The date range must start before it ends and stay within 366 days.',
  kind: 'Show must be human, bot or all.',
  version: "Target version must be one of this link's versions.",
};

function failure(field: AnalyticsFilterField): ParseFiltersResult {
  return { ok: false, error: { field, message: MESSAGES[field] } };
}

function firstDefined(...values: (string | undefined)[]): string | undefined {
  const found = values.find((value) => value !== undefined && value.trim() !== '');
  return found === undefined ? undefined : found.trim();
}

/**
 * True when the written fields survive a UTC round-trip. Date.parse turns
 * 2026-02-31 into 2026-03-03 and 24:00 into the next midnight, so the calendar
 * is checked before the value is trusted. The zone is irrelevant here: only the
 * fields exactly as written are validated.
 */
function isRealCalendarTime(match: RegExpExecArray): boolean {
  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);
  const hour = Number(match[4]);
  const minute = Number(match[5]);
  const second = Number(match[6] ?? '00');

  // setUTCFullYear (not Date.UTC) so years below 100 are not shifted to 19xx.
  const probe = new Date(0);
  probe.setUTCFullYear(year, month - 1, day);
  probe.setUTCHours(hour, minute, second, 0);
  return (
    probe.getUTCFullYear() === year &&
    probe.getUTCMonth() === month - 1 &&
    probe.getUTCDate() === day &&
    probe.getUTCHours() === hour &&
    probe.getUTCMinutes() === minute &&
    probe.getUTCSeconds() === second
  );
}

/** Date-only values are UTC days; `to` is inclusive, so it ends at 23:59:59.999. */
function parseBoundary(raw: string, edge: 'from' | 'to'): Date | null {
  if (DATE_ONLY.test(raw)) {
    const start = new Date(`${raw}T00:00:00.000Z`);
    // Reject rolled-over dates such as 2026-02-31.
    if (Number.isNaN(start.getTime()) || start.toISOString().slice(0, 10) !== raw) return null;
    return edge === 'to' ? new Date(start.getTime() + DAY_MS - 1) : start;
  }
  const match = DATE_TIME.exec(raw);
  if (!match || !isRealCalendarTime(match)) return null;
  // A datetime-local value has no zone; UTC is the product-wide reading.
  const instant = new Date(match[7] === undefined ? `${raw}Z` : raw);
  return Number.isNaN(instant.getTime()) ? null : instant;
}

function kindFrom(query: QueryShape): AnalyticsKind | 'invalid' {
  const raw = firstDefined(query.kind, query.type, query.filter)?.toLowerCase();
  if (raw === undefined) {
    const stacked = firstDefined(query.stacked)?.toLowerCase();
    return stacked === '1' || stacked === 'true' ? 'all' : 'human';
  }
  if (raw === 'human' || raw === 'humans') return 'human';
  if (raw === 'bot' || raw === 'bots') return 'bot';
  if (raw === 'all' || raw === 'stacked') return 'all';
  return 'invalid';
}

function versionFrom(query: QueryShape, versions: number[]): number | null | 'invalid' {
  const raw = firstDefined(query.version, query.target);
  if (raw === undefined) return null;
  if (!/^\d+$/.test(raw)) return 'invalid';
  const version = Number.parseInt(raw, 10);
  return versions.includes(version) ? version : 'invalid';
}

function fieldFor(issuePath: PropertyKey | undefined): AnalyticsFilterField {
  if (issuePath === 'from' || issuePath === 'start') return 'from';
  if (issuePath === 'to' || issuePath === 'end') return 'to';
  if (issuePath === 'kind' || issuePath === 'type' || issuePath === 'filter') return 'kind';
  if (issuePath === 'version' || issuePath === 'target') return 'version';
  return 'range';
}

/**
 * Resolves raw GET query values into one inclusive UTC range plus the series
 * kind and optional target version. Missing bounds default to the link's data
 * extent, so an unfiltered page always shows every hit.
 */
export function parseAnalyticsFilters(raw: unknown, options: ParseFilterOptions): ParseFiltersResult {
  const parsed = querySchema.safeParse(raw ?? {});
  if (!parsed.success) return failure(fieldFor(parsed.error.issues[0]?.path[0]));
  const query = parsed.data;

  const fromRaw = firstDefined(query.from, query.start);
  const toRaw = firstDefined(query.to, query.end);
  const from = fromRaw === undefined ? new Date(options.extent.from) : parseBoundary(fromRaw, 'from');
  if (!from || Number.isNaN(from.getTime())) return failure('from');
  const to = toRaw === undefined ? new Date(options.extent.to) : parseBoundary(toRaw, 'to');
  if (!to || Number.isNaN(to.getTime())) return failure('to');
  if (from.getTime() > to.getTime()) return failure('range');
  const maxRangeDays = options.maxRangeDays ?? MAX_RANGE_DAYS;
  if (to.getTime() - from.getTime() > maxRangeDays * DAY_MS) return failure('range');

  const kind = kindFrom(query);
  if (kind === 'invalid') return failure('kind');
  const version = versionFrom(query, options.versions);
  if (version === 'invalid') return failure('version');

  const active =
    fromRaw !== undefined ||
    toRaw !== undefined ||
    firstDefined(
      query.kind,
      query.type,
      query.filter,
      query.version,
      query.target,
      query.stacked,
    ) !== undefined;

  return {
    ok: true,
    filters: {
      from: from.toISOString(),
      to: to.toISOString(),
      kind,
      version,
      active,
    },
  };
}

/** Query keys that already decide the kind; their presence suppresses the default. */
const KIND_KEYS = ['kind', 'type', 'filter', 'stacked'] as const;
/** Every key the shared parser reads, for the "has the owner filtered anything" flag. */
const FILTER_KEYS = ['from', 'start', 'to', 'end', ...KIND_KEYS, 'version', 'target'] as const;

/** Whether the request actually carried one of `keys` - a default is not a filter. */
export function hasQueryValue(raw: unknown, keys: readonly string[]): boolean {
  if (raw === null || typeof raw !== 'object') return false;
  const query = raw as Record<string, unknown>;
  return keys.some((key) => {
    const value = query[key];
    return typeof value === 'string' && value.trim() !== '';
  });
}

/**
 * The analytics filter contract with one raw-log default: `kind=all`, so the
 * table and the exports show bots and duplicates unless the owner narrows
 * them. An explicit kind (or the stacked alias) always wins, and the injected
 * default never counts as an active filter.
 */
export function parseHitTableFilters(raw: unknown, options: ParseFilterOptions): ParseFiltersResult {
  if (hasQueryValue(raw, KIND_KEYS)) return parseAnalyticsFilters(raw, options);
  if (raw !== null && raw !== undefined && (typeof raw !== 'object' || Array.isArray(raw))) {
    return parseAnalyticsFilters(raw, options);
  }
  const active = hasQueryValue(raw, FILTER_KEYS);
  const result = parseAnalyticsFilters({ ...(raw ?? {}), kind: 'all' }, options);
  return result.ok ? { ok: true, filters: { ...result.filters, active } } : result;
}
