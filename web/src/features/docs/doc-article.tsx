import type { ReactNode } from 'react';
import { PageHeader } from '../../components/ui/controls';

/** Shared docs prose: one reading column, one section shape, one list style. */

export function DocArticle({
  title,
  description,
  children,
}: {
  title: string;
  description: string;
  children: ReactNode;
}) {
  return (
    <article className="min-w-0 max-w-[720px]">
      <PageHeader eyebrow="Docs" title={title} description={description} />
      <div className="mt-8 space-y-8">{children}</div>
    </article>
  );
}

export function DocSection({
  id,
  title,
  children,
}: {
  id: string;
  title: string;
  children: ReactNode;
}) {
  const headingId = `${id}-heading`;
  return (
    <section aria-labelledby={headingId} className="min-w-0 scroll-mt-6">
      <h2 id={headingId} className="text-xl/[28px] font-semibold tracking-[-0.015em] text-ink">
        {title}
      </h2>
      <div className="mt-3 space-y-3 font-serif text-base/[26px] text-ink">{children}</div>
    </section>
  );
}

export function DocList({ children }: { children: ReactNode }) {
  return <ul className="list-disc space-y-2 pl-5 marker:text-muted">{children}</ul>;
}

/** Inline value a reader might copy: a field name, slug, header or status. */
export function DocMono({ children }: { children: ReactNode }) {
  return (
    <code className="rounded-sm bg-surface-2 px-1 py-0.5 font-mono text-[13px]/[20px] break-words">
      {children}
    </code>
  );
}
