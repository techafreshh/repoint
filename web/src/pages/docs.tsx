import { Alert, Badge, Button, Card, EmptyState, Field, HealthBadge, PageHeader, Skeleton } from '../components/ui/controls';

const COLORS = [
  { name: '--color-bg', value: '#FAFAFA', className: 'bg-bg' },
  { name: '--color-surface', value: '#FFFFFF', className: 'bg-surface' },
  { name: '--color-ink', value: '#171717', className: 'bg-ink' },
  { name: '--color-muted', value: '#525252', className: 'bg-muted' },
  { name: '--color-border', value: '#E5E5E5', className: 'bg-border' },
  { name: '--color-accent', value: '#6366F1', className: 'bg-accent' },
  { name: '--color-success', value: '#15803D', className: 'bg-success' },
  { name: '--color-warning', value: '#B45309', className: 'bg-warning' },
  { name: '--color-danger', value: '#B91C1C', className: 'bg-danger' },
  { name: '--color-chart-human', value: '#2563EB', className: 'bg-chart-human' },
  { name: '--color-chart-bot', value: '#94A3B8', className: 'bg-chart-bot' },
  { name: '--color-chart-duplicate', value: '#F59E0B', className: 'bg-chart-duplicate' },
];

const TYPE_SCALE = [
  { label: '14 / caption', className: 'text-sm/[20px] font-medium', sample: 'Labels, hints, badges' },
  { label: '16 / body', className: 'text-base/[24px]', sample: 'Body copy and card titles' },
  { label: '20 / section', className: 'text-xl/[28px] font-semibold', sample: 'Section titles' },
  { label: '24 / page', className: 'text-2xl/[32px] font-semibold', sample: 'Page titles' },
  { label: '32 / display', className: 'text-[32px]/[40px] font-semibold tracking-[-0.02em]', sample: 'Display' },
];

const NAV = [
  { href: '#tokens', label: 'Tokens' },
  { href: '#typography', label: 'Typography' },
  { href: '#components', label: 'Components' },
  { href: '#states', label: 'States' },
];

/** The visual contract, rendered with the same primitives the app uses. */
export function DocsPage() {
  return (
    <div className="mx-auto w-full max-w-[1120px] px-4 py-8 sm:px-6 sm:py-10">
      <PageHeader
        eyebrow="Docs"
        title="Design reference"
        description="The tokens, type scale and components every Repoint screen reuses. The source of truth is DESIGN.md at the repo root, with the library ledger in docs/UI_LIBRARY.md."
      />

      <nav aria-label="On this page" className="mt-6 flex flex-wrap gap-2 border-b border-border pb-4">
        {NAV.map((item) => (
          <a
            key={item.href}
            href={item.href}
            className="inline-flex h-8 items-center rounded-control border border-border bg-surface px-3 text-[13px] font-medium text-muted transition-colors duration-150 ease-out hover:border-border-strong hover:text-ink motion-reduce:transition-none"
          >
            {item.label}
          </a>
        ))}
      </nav>

      <section id="tokens" aria-labelledby="tokens-heading" className="mt-10 scroll-mt-6">
        <h2 id="tokens-heading" className="text-xl/[28px] font-semibold tracking-[-0.015em] text-ink">
          Tokens
        </h2>
        <p className="mt-1 max-w-[72ch] text-sm/[22px] text-muted">
          Semantic tokens only; components never use raw hex. Dark mode overrides the same names under
          the theme attribute, and the techa-ui <span className="font-mono text-[13px]">--rb-*</span> extension
          tokens map onto the accent and radius scale.
        </p>
        <ul className="mt-4 grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
          {COLORS.map((token) => (
            <li key={token.name}>
              <Card className="p-3">
                <div
                  className={`h-14 rounded-control ring-1 ring-border ring-inset ${token.className}`}
                />
                <p className="mt-2.5 font-mono text-[13px]/[18px] break-all text-ink">{token.name}</p>
                <p className="font-mono text-[13px]/[18px] text-muted">{token.value}</p>
              </Card>
            </li>
          ))}
        </ul>
      </section>

      <section id="typography" aria-labelledby="type-heading" className="mt-10 scroll-mt-6">
        <h2 id="type-heading" className="text-xl/[28px] font-semibold tracking-[-0.015em] text-ink">
          Typography
        </h2>
        <p className="mt-1 max-w-[72ch] text-sm/[22px] text-muted">
          Inter for UI, JetBrains Mono for anything a user might copy. Base 16px; numbers are tabular.
        </p>
        <ul className="mt-4 divide-y divide-border border-y border-border">
          {TYPE_SCALE.map((entry) => (
            <li
              key={entry.label}
              className="flex flex-wrap items-baseline justify-between gap-3 py-3"
            >
              <span className="font-mono text-[13px]/[18px] text-muted">{entry.label}</span>
              <span className={`${entry.className} min-w-0 text-ink`}>{entry.sample}</span>
            </li>
          ))}
        </ul>
      </section>

      <section id="components" aria-labelledby="components-heading" className="mt-10 scroll-mt-6">
        <h2 id="components-heading" className="text-xl/[28px] font-semibold tracking-[-0.015em] text-ink">
          Components
        </h2>
        <p className="mt-1 max-w-[72ch] text-sm/[22px] text-muted">
          The primitives in <span className="font-mono text-[13px]">web/src/components/ui</span>, plus the
          techa-ui components vendored under <span className="font-mono text-[13px]">web/src/components/techa</span>.
        </p>

        <div className="mt-4 grid gap-3 md:grid-cols-2">
          <Card className="min-w-0 p-5">
            <h3 className="text-base/[24px] font-semibold text-ink">Buttons</h3>
            <div className="mt-3 flex flex-wrap items-center gap-2">
              <Button variant="primary">Primary</Button>
              <Button variant="secondary">Secondary</Button>
              <Button variant="ghost">Ghost</Button>
              <Button variant="danger">Danger</Button>
              <Button variant="secondary" disabled aria-describedby="docs-disabled-reason">Disabled</Button>
            </div>
            <p id="docs-disabled-reason" className="mt-3 text-[13px]/[18px] text-muted">
              Disabled controls stay visible and explain why nearby.
            </p>
          </Card>

          <Card className="min-w-0 p-5">
            <h3 className="text-base/[24px] font-semibold text-ink">Badges</h3>
            <div className="mt-3 flex flex-wrap items-center gap-2">
              <Badge>v1</Badge>
              <Badge tone="ok">current</Badge>
              <Badge tone="warn">Duplicate</Badge>
              <Badge tone="danger">error</Badge>
              <HealthBadge health="unknown" />
              <HealthBadge health="ok" />
              <HealthBadge health="warn" />
              <HealthBadge health="error" />
            </div>
            <p className="mt-3 text-[13px]/[18px] text-muted">
              Health, version and expiry always pair color with a text label.
            </p>
          </Card>

          <Card className="min-w-0 p-5">
            <h3 className="text-base/[24px] font-semibold text-ink">Alerts</h3>
            <div className="mt-3 space-y-2">
              <Alert tone="danger" title="Target unreachable.">Check that the URL is public, then repoint again.</Alert>
              <Alert tone="warning" title="Private video.">The target answers, but viewers may need permission.</Alert>
              <Alert tone="note" title="Filtered range.">The summary keeps all three totals.</Alert>
              <Alert tone="success" title="Repointed to v2.">2 of 3 repoints left.</Alert>
            </div>
          </Card>

          <Card className="min-w-0 p-5">
            <h3 className="text-base/[24px] font-semibold text-ink">Form controls</h3>
            <div className="mt-3 space-y-3">
              <Field id="docs-slug" label="Slug" placeholder="acme-demo" hint="3-40 characters: a-z, 0-9 and hyphens." />
              <Field id="docs-invalid" label="Invalid" defaultValue="taken-slug" error="That slug is already taken." />
            </div>
          </Card>
        </div>
      </section>

      <section id="states" aria-labelledby="states-heading" className="mt-10 scroll-mt-6">
        <h2 id="states-heading" className="text-xl/[28px] font-semibold tracking-[-0.015em] text-ink">
          States
        </h2>
        <ul className="mt-3 grid gap-3 sm:grid-cols-2">
          <li className="min-w-0">
            <Card className="min-w-0 p-5">
              <p className="text-sm font-medium text-ink">Loading…</p>
              <div className="mt-3 space-y-2" aria-hidden="true">
                <Skeleton className="h-3.5 w-1/3" />
                <Skeleton className="h-3.5 w-2/3" />
                <Skeleton className="h-9 w-24" />
              </div>
            </Card>
          </li>
          <li className="min-w-0">
            <EmptyState title="Empty" description="No links yet - create one to see it here." />
          </li>
        </ul>
      </section>
    </div>
  );
}
