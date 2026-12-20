import type { LinkHistoryItem } from '../../api/types';
import { Badge, HealthBadge } from '../../components/ui/controls';
import { formatTimestamp } from '../../lib/format';
import { useMediaQuery } from '../../lib/use-media-query';

function VersionCell({ item }: { item: LinkHistoryItem }) {
  return (
    <div className="flex flex-wrap items-center gap-2">
      <Badge>v{item.version}</Badge>
      {item.isCurrent && <Badge tone="ok">current</Badge>}
      {item.transitionFrom !== null && (
        <span className="font-mono text-[13px]/[18px] text-muted">
          v{item.transitionFrom} → v{item.version}
        </span>
      )}
    </div>
  );
}

export function HistoryTable({
  history,
  slug,
  hasRepoints,
}: {
  history: LinkHistoryItem[];
  slug: string;
  hasRepoints: boolean;
}) {
  const wide = useMediaQuery('(min-width: 640px)');

  return (
    <section id="target-history" aria-labelledby="history-heading" className="min-w-0">
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <h2 id="history-heading" className="text-xl/[28px] font-semibold tracking-[-0.015em] text-ink">
          Target history
          <span className="ml-2 font-mono text-sm font-normal text-muted">{history.length}</span>
        </h2>
        <p className="text-[13px]/[18px] text-muted">Oldest first; every version is immutable.</p>
      </div>

      {!hasRepoints && (
        <p id="history-empty" className="mt-2 text-sm/[22px] text-muted">
          No repoints yet - the original target is the only version.
        </p>
      )}

      <div className="mt-3 min-w-0 overflow-hidden rounded-card border border-border bg-surface">
        {wide ? (
          <div className="min-w-0 overflow-x-auto">
            <table className="w-full min-w-[640px] text-left text-sm/[20px]">
              <caption className="sr-only">Target versions for {slug}</caption>
              <thead className="border-b border-border bg-surface-2/60 text-[12px]/[16px] uppercase text-muted">
                <tr>
                  {['Version', 'Target', 'Health', 'Who', 'When'].map((column) => (
                    <th key={column} scope="col" className="px-4 py-2.5 font-medium">{column}</th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {history.map((item) => (
                  <tr
                    key={item.version}
                    data-history-row
                    data-version={item.version}
                    className="border-b border-border last:border-b-0"
                  >
                    <td className="px-4 py-3"><VersionCell item={item} /></td>
                    <td className="max-w-[40ch] px-4 py-3 font-mono text-[13px]/[18px] break-all">{item.targetUrl}</td>
                    <td className="px-4 py-3">
                      <div className="flex flex-wrap items-baseline gap-2">
                        <HealthBadge health={item.health} />
                        {item.healthDetail && (
                          <span className="text-[13px]/[18px] text-muted">{item.healthDetail}</span>
                        )}
                      </div>
                    </td>
                    <td className="px-4 py-3 font-mono text-[13px]/[18px] break-all">{item.actorLogin ?? 'unknown'}</td>
                    <td className="px-4 py-3 font-mono text-[13px]/[18px] break-all text-muted">
                      {formatTimestamp(item.createdAt) ?? 'unknown'}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : (
          <ul className="divide-y divide-border">
            {history.map((item) => (
              <li key={item.version} data-history-row data-version={item.version} className="min-w-0 p-4">
                <p className="text-[13px]/[18px] text-muted">Version</p>
                <VersionCell item={item} />
                <p className="mt-2 text-[13px]/[18px] text-muted">Target</p>
                <p className="font-mono text-[13px]/[18px] break-all">{item.targetUrl}</p>
                <p className="mt-2 text-[13px]/[18px] text-muted">Health</p>
                <div className="flex flex-wrap items-center gap-2">
                  <HealthBadge health={item.health} />
                  {item.healthDetail && (
                    <span className="text-[13px]/[18px] text-muted">{item.healthDetail}</span>
                  )}
                </div>
                <p className="mt-2 text-[13px]/[18px] text-muted">Who</p>
                <p className="font-mono text-[13px]/[18px] break-all">{item.actorLogin ?? 'unknown'}</p>
                <p className="mt-2 text-[13px]/[18px] text-muted">When</p>
                <p className="font-mono text-[13px]/[18px] break-all">{formatTimestamp(item.createdAt) ?? 'unknown'}</p>
              </li>
            ))}
          </ul>
        )}
      </div>
    </section>
  );
}
