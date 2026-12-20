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
        <span className="font-mono text-[13px]/[18px] text-neutral-900/66 dark:text-neutral-100/66">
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
        <h2 id="history-heading" className="text-[20px]/[24px] font-[450] tracking-[-0.015em]">
          Target history
          <span className="ml-1 font-mono text-[13px] font-normal text-neutral-900/66 dark:text-neutral-100/66">
            {history.length}
          </span>
        </h2>
        <p className="text-[14px]/[20px] text-neutral-900/66 dark:text-neutral-100/66">
          Oldest first; every version is immutable.
        </p>
      </div>

      {!hasRepoints && (
        <p id="history-empty" className="mt-2 text-[14px]/[20px] text-neutral-900/66 dark:text-neutral-100/66">
          No repoints yet - the original target is the only version.
        </p>
      )}

      <div className="mt-3 min-w-0 overflow-hidden rounded-[var(--rb-r-lg,10px)] border border-neutral-900/10 bg-white dark:border-neutral-100/14 dark:bg-neutral-900">
        {wide ? (
          <table className="w-full text-left text-[14px]/[20px]">
            <caption className="sr-only">Target versions for {slug}</caption>
            <thead className="border-b border-neutral-900/8 bg-neutral-900/4 dark:border-neutral-100/8 dark:bg-neutral-100/4">
              <tr>
                {['Version', 'Target', 'Health', 'Who', 'When'].map((column) => (
                  <th key={column} scope="col" className="px-4 py-3 font-[450]">{column}</th>
                ))}
              </tr>
            </thead>
            <tbody>
              {history.map((item) => (
                <tr
                  key={item.version}
                  data-history-row
                  data-version={item.version}
                  className="border-b border-neutral-900/8 last:border-b-0 dark:border-neutral-100/8"
                >
                  <td className="px-4 py-3"><VersionCell item={item} /></td>
                  <td className="max-w-[40ch] px-4 py-3 font-mono text-[13px]/[18px] break-all">{item.targetUrl}</td>
                  <td className="px-4 py-3">
                    <div className="flex flex-wrap items-baseline gap-2">
                      <HealthBadge health={item.health} />
                      {item.healthDetail && (
                        <span className="text-[13px]/[18px] text-neutral-900/66 dark:text-neutral-100/66">{item.healthDetail}</span>
                      )}
                    </div>
                  </td>
                  <td className="px-4 py-3 font-mono text-[13px]/[18px] break-all">{item.actorLogin ?? 'unknown'}</td>
                  <td className="px-4 py-3 font-mono text-[13px]/[18px] break-all">
                    {formatTimestamp(item.createdAt) ?? 'unknown'}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        ) : (
          <ul>
            {history.map((item) => (
              <li
                key={item.version}
                data-history-row
                data-version={item.version}
                className="border-b border-neutral-900/8 p-4 last:border-b-0 dark:border-neutral-100/8"
              >
                <p className="text-[13px]/[18px] text-neutral-900/66 dark:text-neutral-100/66">Version</p>
                <VersionCell item={item} />
                <p className="mt-2 text-[13px]/[18px] text-neutral-900/66 dark:text-neutral-100/66">Target</p>
                <p className="font-mono text-[13px]/[18px] break-all">{item.targetUrl}</p>
                <p className="mt-2 text-[13px]/[18px] text-neutral-900/66 dark:text-neutral-100/66">Health</p>
                <div className="flex flex-wrap items-center gap-2">
                  <HealthBadge health={item.health} />
                  {item.healthDetail && (
                    <span className="text-[13px]/[18px] text-neutral-900/66 dark:text-neutral-100/66">{item.healthDetail}</span>
                  )}
                </div>
                <p className="mt-2 text-[13px]/[18px] text-neutral-900/66 dark:text-neutral-100/66">Who</p>
                <p className="font-mono text-[12px]/[16px] break-all">{item.actorLogin ?? 'unknown'}</p>
                <p className="mt-2 text-[13px]/[18px] text-neutral-900/66 dark:text-neutral-100/66">When</p>
                <p className="font-mono text-[12px]/[16px] break-all">{formatTimestamp(item.createdAt) ?? 'unknown'}</p>
              </li>
            ))}
          </ul>
        )}
      </div>
    </section>
  );
}
