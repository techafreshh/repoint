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
// A timestamp without an explicit offset would be read in the server's local
// time, so only Z or a numeric offset is accepted.
const INSTANT = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}(?::\d{2}(?:\.\d{1,3})?)?(?:Z|[+-]\d{2}:\d{2})$/;

const MESSAGES: Record<AnalyticsFilterField, string> = {
  from: 'From must be a UTC date (YYYY-MM-DD) or an ISO timestamp with a timezone.',
  to: 'To must be a UTC date (YYYY-MM-DD) or an ISO timestamp with a timezone.',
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

/** Date-only values are UTC days; `to` is inclusive, so it ends at 23:59:59.999. */
function parseBoundary(raw: string, edge: 'from' | 'to'): Date | null {
  if (DATE_ONLY.test(raw)) {
    const start = new Date(`${raw}T00:00:00.000Z`);
    // Reject rolled-over dates such as 2026-02-31.
    if (Number.isNaN(start.getTime()) || start.toISOString().slice(0, 10) !== raw) return null;
    return edge === 'to' ? new Date(start.getTime() + DAY_MS - 1) : start;
  }
  if (!INSTANT.test(raw)) return null;
  const instant = new Date(raw);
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

/** `YYYY-MM-DD` for a native date input, from an ISO instant. */
export function dateInputValue(iso: string): string {
  return iso.slice(0, 10);
}
