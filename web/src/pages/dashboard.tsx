import { useCallback, useEffect, useState } from 'react';
import { api } from '../api/client';
import type { LinkListItem, LinksResponse } from '../api/types';
import { Alert, Card, EmptyState, PageHeader, Skeleton, buttonClass } from '../components/ui/controls';
import { CreateLinkForm } from '../features/links/create-link-form';
import { LinksTable } from '../features/links/links-table';
import { useSession } from '../lib/session';

function LoadingRows() {
  return (
    <div id="links-loading" aria-hidden="true" className="mt-3 space-y-2">
      {[0, 1, 2].map((index) => (
        <Card key={index} className="space-y-3 p-4">
          <Skeleton className="h-3.5 w-1/3" />
          <Skeleton className="h-3 w-2/3" />
          <Skeleton className="h-3 w-1/4" />
        </Card>
      ))}
    </div>
  );
}

export function DashboardPage() {
  const { me } = useSession();
  const [items, setItems] = useState<LinkListItem[] | null>(null);
  const [failed, setFailed] = useState(false);
  const [pending, setPending] = useState(false);

  const load = useCallback(async () => {
    try {
      setFailed(false);
      const data = await api<LinksResponse>('/api/links');
      setItems(data.items);
    } catch {
      setFailed(true);
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  // A created link is only visible after the list re-reads; the skeleton
  // covers that round trip.
  const afterCreate = useCallback(() => {
    setPending(true);
    void load().finally(() => setPending(false));
  }, [load]);

  return (
    <div className="mx-auto w-full max-w-[1120px] px-4 py-8 sm:px-6 sm:py-10">
      <PageHeader
        eyebrow="Dashboard"
        title="Your links"
        description="One stable short URL per submission. Repoint it whenever the target changes - every version stays on record."
        actions={
          me?.user && (
            <span className="inline-flex min-w-0 items-center gap-2 rounded-full border border-border bg-surface py-1 pr-3 pl-1 text-[13px]/[18px] text-muted">
              <span
                aria-hidden="true"
                className="flex size-6 shrink-0 items-center justify-center rounded-full bg-surface-2 font-mono text-[12px] font-medium text-ink"
              >
                {me.user.login.slice(0, 1).toUpperCase()}
              </span>
              <span className="min-w-0 truncate">
                Signed in as <span className="font-mono text-ink">{me.user.login}</span>
              </span>
            </span>
          )
        }
      />

      <div className="mt-8 space-y-8">
        <CreateLinkForm onCreated={afterCreate} />

        <section
          id="links-region"
          aria-labelledby="links-heading"
          aria-busy={pending}
          className="min-w-0"
        >
          <div className="flex flex-wrap items-baseline justify-between gap-2">
            <h2 id="links-heading" className="text-xl/[28px] font-semibold tracking-[-0.015em] text-ink">
              Links
              {items && items.length > 0 && (
                <span className="ml-2 font-mono text-sm font-normal text-muted">{items.length}</span>
              )}
            </h2>
            {items && items.length > 0 && (
              <p className="text-[13px]/[18px] text-muted">Select a slug to open its evidence, repoint form and history.</p>
            )}
          </div>

          {failed ? (
            <div className="mt-3">
              <Alert tone="danger" role="alert" title="Could not load links">
                Reload the page to try again; the create form above still works.
              </Alert>
            </div>
          ) : items === null || pending ? (
            <LoadingRows />
          ) : items.length === 0 ? (
            <div className="mt-3">
              <EmptyState
                title="No links yet"
                description="A link keeps one stable short URL while its target can change - create one above and repoint it any time."
                action={
                  <a href="#create-link" className={buttonClass('primary', 'lg')}>
                    Create your first link
                  </a>
                }
              />
            </div>
          ) : (
            <LinksTable items={items} />
          )}
        </section>
      </div>
    </div>
  );
}
