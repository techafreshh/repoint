import { useEffect, useState } from 'react';
import type { AnalyticsKind, FiltersJson } from '../../api/types';
import { Button, FIELD, HINT, LABEL, cx } from '../../components/ui/controls';
import { dateTimeInputValue } from '../../lib/format';

export interface AppliedFilters {
  from: string;
  to: string;
  kind: AnalyticsKind;
  version: string;
}

export interface FilterBarProps {
  idPrefix: string;
  submitLabel: string;
  filters: FiltersJson;
  versions: number[];
  active: boolean;
  errorField: string | null;
  errorId: string;
  kindLabels: Record<AnalyticsKind, string>;
  onApply(next: AppliedFilters): void;
  onReset(): void;
}

const KIND_ORDER: AnalyticsKind[] = ['human', 'bot', 'all'];

/**
 * The one date/kind/version bar shared by analytics and raw hits. It submits
 * the same query parameters the server-rendered form did, so the URL stays
 * shareable and the SPA parser and export API agree.
 */
export function FilterBar({
  idPrefix,
  submitLabel,
  filters,
  versions,
  active,
  errorField,
  errorId,
  kindLabels,
  onApply,
  onReset,
}: FilterBarProps) {
  const [from, setFrom] = useState(() => dateTimeInputValue(filters.from));
  const [to, setTo] = useState(() => dateTimeInputValue(filters.to));
  const [kind, setKind] = useState<AnalyticsKind>(filters.kind);
  const [version, setVersion] = useState(filters.version === null ? '' : String(filters.version));

  // A new server response (after apply/reset) is the source of truth.
  useEffect(() => {
    setFrom(dateTimeInputValue(filters.from));
    setTo(dateTimeInputValue(filters.to));
    setKind(filters.kind);
    setVersion(filters.version === null ? '' : String(filters.version));
  }, [filters]);

  const invalid = (field: string) => errorField === field || errorField === 'range';

  return (
    <form
      id={`${idPrefix}-filters`}
      onSubmit={(event) => {
        event.preventDefault();
        onApply({ from, to, kind, version });
      }}
      className="min-w-0"
    >
      <div className="grid min-w-0 gap-4 sm:grid-cols-2 lg:grid-cols-[minmax(0,1.25fr)_minmax(0,1.25fr)_auto_minmax(0,0.75fr)] lg:items-start">
        <div className="min-w-0">
          <label className={LABEL} htmlFor={`${idPrefix}-from`}>From</label>
          <input
            className={cx('mt-1.5 text-[13px] sm:text-[13px]', FIELD, 'font-mono')}
            id={`${idPrefix}-from`}
            name="from"
            type="datetime-local"
            step="any"
            autoComplete="off"
            value={from}
            onChange={(event) => setFrom(event.target.value)}
            aria-invalid={invalid('from') || undefined}
            aria-describedby={invalid('from') ? errorId : undefined}
          />
        </div>
        <div className="min-w-0">
          <label className={LABEL} htmlFor={`${idPrefix}-to`}>To</label>
          <input
            className={cx('mt-1.5 text-[13px] sm:text-[13px]', FIELD, 'font-mono')}
            id={`${idPrefix}-to`}
            name="to"
            type="datetime-local"
            step="any"
            autoComplete="off"
            value={to}
            onChange={(event) => setTo(event.target.value)}
            aria-invalid={invalid('to') || undefined}
            aria-describedby={invalid('to') ? errorId : undefined}
          />
        </div>
        <fieldset className="min-w-0" aria-describedby={errorField === 'kind' ? errorId : undefined}>
          <legend className={LABEL}>Show</legend>
          <div className="mt-1.5 flex flex-wrap gap-1.5">
            {KIND_ORDER.map((option) => (
              <label key={option} className="min-w-0">
                <input
                  type="radio"
                  name="kind"
                  value={option}
                  checked={kind === option}
                  onChange={() => setKind(option)}
                  className="peer sr-only"
                />
                <span className="flex h-10 min-h-10 items-center justify-center rounded-control border border-border bg-surface px-3 text-sm font-medium text-muted transition-colors duration-150 ease-out peer-checked:border-accent peer-checked:bg-accent peer-checked:text-accent-ink peer-focus-visible:outline-2 peer-focus-visible:outline-offset-2 peer-focus-visible:outline-accent hover:border-border-strong hover:text-ink peer-checked:hover:text-accent-ink motion-reduce:transition-none sm:h-9">
                  {kindLabels[option]}
                </span>
              </label>
            ))}
          </div>
        </fieldset>
        <div className="min-w-0">
          <label className={LABEL} htmlFor={`${idPrefix}-version`}>Target version</label>
          <select
            className={cx('mt-1.5 pr-8', FIELD)}
            id={`${idPrefix}-version`}
            name="version"
            value={version}
            onChange={(event) => setVersion(event.target.value)}
            aria-invalid={errorField === 'version' || undefined}
            aria-describedby={errorField === 'version' ? errorId : undefined}
          >
            <option value="">All versions</option>
            {versions.map((value) => (
              <option key={value} value={value}>{`v${value}`}</option>
            ))}
          </select>
        </div>
      </div>

      <div className="mt-3 flex flex-wrap items-center gap-2">
        <Button type="submit" variant="primary">{submitLabel}</Button>
        <Button type="button" variant="ghost" onClick={onReset}>Reset</Button>
        {active && (
          <span className="inline-flex items-center rounded-full border border-accent/30 bg-accent/10 px-2.5 py-0.5 text-[13px]/[18px] font-medium text-accent">
            filtered
          </span>
        )}
      </div>
      <p className={HINT}>
        Times are UTC. {filters.kind === 'all' ? 'Bots and duplicates stay in the log.' : 'The summary keeps all three totals for the selected range.'}
      </p>
    </form>
  );
}
