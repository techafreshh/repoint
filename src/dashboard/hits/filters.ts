import {
  dateTimeInputValue,
  parseAnalyticsFilters,
  type AnalyticsFilters,
  type AnalyticsKind,
  type ParseFilterOptions,
  type ParseFiltersResult,
} from '../analytics/filters.js';

/** Query keys that already decide the kind; their presence suppresses the default. */
const KIND_KEYS = ['kind', 'type', 'filter', 'stacked'] as const;
/** Every key the shared parser reads, for the "has the owner filtered anything" flag. */
const FILTER_KEYS = ['from', 'start', 'to', 'end', ...KIND_KEYS, 'version', 'target'] as const;

export interface HitKindOption {
  value: AnalyticsKind;
  label: string;
  checked: boolean;
}

export interface HitVersionOption {
  value: string;
  label: string;
  selected: boolean;
}

export interface HitFiltersView {
  action: string;
  resetHref: string;
  /** Normalized datetime-local value in UTC, not a date. */
  from: string;
  /** Normalized datetime-local value in UTC, not a date. */
  to: string;
  kindOptions: HitKindOption[];
  versionOptions: HitVersionOption[];
  active: boolean;
  /** The rejected filter, so its control can carry aria-invalid. */
  errorField: string | null;
}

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

/** Filters for the filter bar when parsing failed: the extent, every hit. */
export function defaultHitFilters(from: string, to: string): AnalyticsFilters {
  return { from, to, kind: 'all', version: null, active: false };
}

export function buildHitFiltersView(
  base: string,
  filters: AnalyticsFilters,
  versions: number[],
  errorField: string | null = null,
): HitFiltersView {
  const action = `${base}#raw-hits`;
  return {
    action,
    resetHref: action,
    from: dateTimeInputValue(filters.from),
    to: dateTimeInputValue(filters.to),
    kindOptions: [
      { value: 'all', label: 'All hits', checked: filters.kind === 'all' },
      { value: 'human', label: 'Humans', checked: filters.kind === 'human' },
      { value: 'bot', label: 'Bots', checked: filters.kind === 'bot' },
    ],
    versionOptions: [
      { value: '', label: 'All versions', selected: filters.version === null },
      ...versions.map((version) => ({
        value: String(version),
        label: `v${version}`,
        selected: filters.version === version,
      })),
    ],
    active: filters.active,
    errorField,
  };
}
