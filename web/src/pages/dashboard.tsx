import { useCallback, useEffect, useState } from 'react';
import { api } from '../api/client';
import type { LinkListItem, LinksResponse } from '../api/types';
import { Alert, Card, EmptyState, Skeleton, buttonClass } from '../components/ui/controls';
import { CreateLinkForm } from '../features/links/create-link-form';
import { LinksTable } from '../features/links/links-table';
import { useSession } from '../lib/session';

function LoadingRows() {
  return (
    <div id="links-loading" aria-hidden="true" className="mt-3 space-y-2">
      {[0, 1, 2].map((index) => (
        <Card key={index} className="space-y-3 p-4">
          <Skeleton className="h-3 w-1/3" />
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
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div className="min-w-0">
          <p className="font-mono text-[12px]/[16px] tracking-widest text-neutral-900/66 uppercase dark:text-neutral-100/66">
            Dashboard
          </p>
          <h1 className="mt-1 text-[24px]/[32px] font-[450] tracking-[-0.015em]">Your links</h1>
        </div>
        {me?.user && (
          <p className="min-w-0 text-[14px]/[20px] text-neutral-900/66 dark:text-neutral-100/66">
            Signed in as{' '}
            <span className="font-mono break-all text-neutral-900 dark:text-neutral-100">{me.user.login}</span>
          </p>
        )}
      </div>

      <div className="mt-8 space-y-6">
        <CreateLinkForm onCreated={afterCreate} />

        <section
          id="links-region"
          aria-labelledby="links-heading"
          aria-busy={pending}
          className="min-w-0"
        >
          <h2 id="links-heading" className="text-[20px]/[24px] font-[450] tracking-[-0.015em]">
            Links
            {items && items.length > 0 && (
              <span className="ml-1 font-mono text-[13px] font-normal text-neutral-900/66 dark:text-neutral-100/66">
                {items.length}
              </span>
            )}
          </h2>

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
                description="A link keeps one stable short URL while its target can change - create one and repoint it any time."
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
