import { useEffect, useState } from 'react';
import type { AnalyticsKind, FiltersJson } from '../../api/types';
import { Button, Card, HINT, LABEL, FIELD, cx } from '../../components/ui/controls';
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
      className="mt-3 min-w-0"
    >
      <Card className="p-4 sm:p-5">
        <div className="grid min-w-0 gap-3 sm:grid-cols-2 lg:grid-cols-4">
          <div className="min-w-0">
            <label className={LABEL} htmlFor={`${idPrefix}-from`}>From</label>
            <input
              className={cx('mt-1.5 px-3', FIELD)}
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
              className={cx('mt-1.5 px-3', FIELD)}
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
                  <span className="flex h-8 min-h-8 items-center justify-center rounded-[var(--rb-r-sm,6px)] border border-neutral-900/12 bg-white px-3 text-[14px]/[16px] font-[450] text-neutral-900/80 transition-colors duration-150 ease-out peer-checked:border-[var(--rb-accent)] peer-checked:bg-[var(--rb-accent)] peer-checked:text-[var(--rb-accent-fg)] peer-focus-visible:outline-2 peer-focus-visible:outline-offset-2 peer-focus-visible:outline-[var(--rb-accent)] hover:border-neutral-900/32 hover:text-neutral-900 motion-reduce:transition-none dark:border-neutral-100/14 dark:bg-neutral-900 dark:text-neutral-100/80 dark:peer-checked:border-[var(--rb-accent)] dark:peer-checked:bg-[var(--rb-accent)] dark:peer-checked:text-[var(--rb-accent-fg)] dark:hover:border-neutral-100/32 dark:hover:text-neutral-100">
                    {kindLabels[option]}
                  </span>
                </label>
              ))}
            </div>
          </fieldset>
          <div className="min-w-0">
            <label className={LABEL} htmlFor={`${idPrefix}-version`}>Target version</label>
            <select
              className={cx('mt-1.5 px-3', FIELD)}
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
          {active && <span className="text-[12px]/[16px] text-neutral-900/66 dark:text-neutral-100/66">filtered</span>}
        </div>
        <p className={HINT}>
          Times are UTC. {filters.kind === 'all' ? 'Bots and duplicates stay in the log.' : 'The summary keeps all three totals for the selected range.'}
        </p>
      </Card>
    </form>
  );
}
