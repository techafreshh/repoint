import { Alert, Badge, Button, Card, EmptyState, Field, HealthBadge, Skeleton } from '../components/ui/controls';

const COLORS = [
  { name: '--rb-accent', value: '#6366F1', className: 'bg-[var(--rb-accent)]' },
  { name: '--color-chart-human', value: '#2563EB', className: 'bg-chart-human' },
  { name: '--color-chart-bot', value: '#94A3B8', className: 'bg-chart-bot' },
  { name: '--color-chart-duplicate', value: '#F59E0B', className: 'bg-chart-duplicate' },
  { name: 'neutral-900', value: '#171717', className: 'bg-neutral-900' },
  { name: 'neutral-100', value: '#F5F5F5', className: 'bg-neutral-100' },
];

const TYPE_SCALE = [
  { label: '12 / caption', className: 'text-[12px]/[16px]', sample: 'Labels, hints, table cells' },
  { label: '14 / body-sm', className: 'text-[14px]/[20px]', sample: 'Body copy and controls' },
  { label: '20 / title', className: 'text-[20px]/[24px]', sample: 'Section titles' },
  { label: '24 / page', className: 'text-[24px]/[32px]', sample: 'Page titles' },
  { label: '32 / display', className: 'text-[32px]/[36px]', sample: 'Display' },
];

/** The visual contract, rendered with the same primitives the app uses. */
export function DocsPage() {
  return (
    <div className="mx-auto w-full max-w-[1120px] px-4 py-8 sm:px-6 sm:py-10">
      <div className="max-w-[720px]">
        <p className="font-mono text-[12px]/[16px] tracking-widest text-neutral-900/66 uppercase dark:text-neutral-100/66">
          Docs
        </p>
        <h1 className="mt-1 text-[24px]/[32px] font-[450] tracking-[-0.015em]">Design reference</h1>
        <p className="mt-2 text-[14px]/[24px] text-neutral-900/66 dark:text-neutral-100/66">
          The tokens, type scale and components every Repoint screen reuses. The source of truth is
          DESIGN.md at the repo root, with the library ledger in docs/UI_LIBRARY.md.
        </p>
      </div>

      <section aria-labelledby="tokens-heading" className="mt-10">
        <h2 id="tokens-heading" className="text-[20px]/[24px] font-[450]">Tokens</h2>
        <p className="mt-1 text-[14px]/[20px] text-neutral-900/66 dark:text-neutral-100/66">
          techa-ui extension tokens and chart series colors. Components never use raw hex.
        </p>
        <ul className="mt-4 grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
          {COLORS.map((token) => (
            <li key={token.name}>
              <Card className="p-3">
                <div className={`h-12 rounded-[var(--rb-r-sm,6px)] ring-1 ring-neutral-900/10 ring-inset ${token.className}`} />
                <p className="mt-2 font-mono text-[13px]/[18px] break-all">{token.name}</p>
                <p className="font-mono text-[13px]/[18px] text-neutral-900/66 dark:text-neutral-100/66">{token.value}</p>
              </Card>
            </li>
          ))}
        </ul>
      </section>

      <section aria-labelledby="type-heading" className="mt-10">
        <h2 id="type-heading" className="text-[20px]/[24px] font-[450]">Typography</h2>
        <p className="mt-1 max-w-[60ch] text-[14px]/[20px] text-neutral-900/66 dark:text-neutral-100/66">
          Inter for UI, JetBrains Mono for anything a user might copy. Base 16px.
        </p>
        <ul className="mt-4">
          {TYPE_SCALE.map((entry) => (
            <li key={entry.label} className="flex flex-wrap items-baseline justify-between gap-2 border-b border-neutral-900/8 py-2 dark:border-neutral-100/8">
              <span className="font-mono text-[13px]/[18px] text-neutral-900/66 dark:text-neutral-100/66">{entry.label}</span>
              <span className={entry.className}>{entry.sample}</span>
            </li>
          ))}
        </ul>
      </section>

      <section aria-labelledby="components-heading" className="mt-10">
        <h2 id="components-heading" className="text-[20px]/[24px] font-[450]">Components</h2>
        <p className="mt-1 text-[14px]/[20px] text-neutral-900/66 dark:text-neutral-100/66">
          The primitives in web/src/components/ui, plus the techa-ui components vendored under
          web/src/components/techa.
        </p>

        <div className="mt-4 grid gap-3 md:grid-cols-2">
          <Card className="min-w-0 p-4">
            <h3 className="text-[16px]/[24px] font-[450]">Buttons</h3>
            <div className="mt-3 flex flex-wrap items-center gap-2">
              <Button variant="primary">Primary</Button>
              <Button variant="secondary">Secondary</Button>
              <Button variant="ghost">Ghost</Button>
              <Button variant="danger">Danger</Button>
              <Button variant="secondary" disabled aria-describedby="docs-disabled-reason">Disabled</Button>
            </div>
            <p id="docs-disabled-reason" className="mt-2 text-[13px]/[18px] text-neutral-900/66 dark:text-neutral-100/66">
              Disabled controls stay visible and explain why nearby.
            </p>
          </Card>

          <Card className="min-w-0 p-4">
            <h3 className="text-[16px]/[24px] font-[450]">Badges</h3>
            <div className="mt-3 flex flex-wrap items-center gap-2">
              <Badge>unknown</Badge>
              <Badge tone="ok">ok</Badge>
              <Badge tone="warn">warn</Badge>
              <HealthBadge health="error" />
              <HealthBadge health="ok" />
            </div>
            <p className="mt-3 text-[14px]/[20px] text-neutral-900/66 dark:text-neutral-100/66">
              Health always pairs a color with a text label.
            </p>
          </Card>

          <Card className="min-w-0 p-4">
            <h3 className="text-[16px]/[24px] font-[450]">Alerts</h3>
            <div className="mt-3 space-y-2">
              <Alert tone="danger" title="Target unreachable.">Check that the URL is public, then repoint again.</Alert>
              <Alert tone="warning" title="Private video.">The target answers, but viewers may need permission.</Alert>
              <Alert tone="note" title="Filtered range.">The summary keeps all three totals.</Alert>
            </div>
          </Card>

          <Card className="min-w-0 p-4">
            <h3 className="text-[16px]/[24px] font-[450]">Form controls</h3>
            <div className="mt-3">
              <Field id="docs-slug" label="Slug" placeholder="acme-demo" hint="3-40 characters: a-z, 0-9 and hyphens." />
            </div>
            <div className="mt-3">
              <Field id="docs-invalid" label="Invalid" defaultValue="taken-slug" error="That slug is already taken." />
            </div>
          </Card>
        </div>
      </section>

      <section aria-labelledby="states-heading" className="mt-10">
        <h2 id="states-heading" className="text-[20px]/[24px] font-[450]">States</h2>
        <ul className="mt-3 grid gap-3 sm:grid-cols-2">
          <li>
            <Card className="min-w-0 p-4">
              <p className="text-[14px]/[20px] font-[450]">Loading…</p>
              <div className="mt-3 space-y-2" aria-hidden="true">
                <Skeleton className="h-3 w-1/3" />
                <Skeleton className="h-3 w-2/3" />
                <Skeleton className="h-8 w-24" />
              </div>
            </Card>
          </li>
          <li>
            <EmptyState title="Empty" description="No links yet - create one to see it here." />
          </li>
        </ul>
      </section>
    </div>
  );
}
