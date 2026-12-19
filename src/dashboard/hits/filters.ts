import type { AnalyticsFilters, AnalyticsKind } from '../../hits/filters.js';
import { dateTimeInputValue } from '../format.js';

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
