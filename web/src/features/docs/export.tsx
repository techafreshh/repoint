import { DocArticle, DocList, DocMono, DocSection } from './doc-article';

const FIELDS: Array<{ name: string; meaning: string }> = [
  { name: 'ts', meaning: 'Hit timestamp in UTC, with seconds.' },
  { name: 'method', meaning: 'HTTP method of the redirect request, GET or HEAD.' },
  { name: 'path', meaning: 'Request path, with the query string stripped.' },
  { name: 'status', meaning: 'HTTP status the redirect answered: 302, or 410 for an expired or removed link. Empty if unknown.' },
  { name: 'ua', meaning: 'The user-agent header exactly as sent. It is self-reported.' },
  { name: 'referer', meaning: 'The referer header exactly as sent. Often empty.' },
  { name: 'device', meaning: 'Coarse best-effort class: mobile, tablet, desktop or bot. Empty on rows written before the column existed.' },
  { name: 'bot', meaning: 'Best-effort label: the named bot rule, unlabeled for a device-classified bot with no name, empty for a non-bot.' },
  { name: 'target_version', meaning: 'The immutable target version that answered this hit.' },
  { name: 'visitor_hash', meaning: '16-character HMAC of the visitor with a daily-rotated salt. Never an IP address, and it changes at UTC midnight.' },
  { name: 'duplicate', meaning: 'true when the same visitor hit this link within 30 seconds of an earlier hit.' },
];

export function ExportDocPage() {
  return (
    <DocArticle
      title="Raw export"
      description="The chart is a view; the raw log is the evidence. This is how to take every filtered hit row with you, and what each field means."
    >
      <DocSection id="get" title="Get the file">
        <p>
          Open a link&apos;s detail page, find the <strong className="font-semibold">Raw hits</strong>{' '}
          card and use <strong className="font-semibold">Export CSV</strong> or{' '}
          <strong className="font-semibold">Export JSON</strong>. The export is owner-only, like every
          other link mutation and read of its evidence.
        </p>
        <p>
          The buttons are disabled, with the reason stated next to them, while the hit list or the
          filters are failing. Fix the filter or reload the page first.
        </p>
      </DocSection>

      <DocSection id="contents" title="What it contains">
        <DocList>
          <li>Every hit matching the current date, kind and version filters - bots and duplicates included, never hidden.</li>
          <li>Rows newest first, the same order as the raw-hit table.</li>
          <li>
            The on-screen table is a latest 100-row window; the export is the whole filtered log.
          </li>
          <li>
            With no filters it is the whole retained log - not capped at 366 days like the chart, so an
            old hit is never silently dropped.
          </li>
        </DocList>
      </DocSection>

      <DocSection id="fields" title="Fields">
        <dl className="grid gap-x-4 gap-y-3 sm:grid-cols-[180px_1fr]">
          {FIELDS.map((field) => (
            <div key={field.name} className="min-w-0 sm:contents">
              <dt className="font-mono text-[13px]/[20px] font-medium break-all text-ink">{field.name}</dt>
              <dd className="mt-0.5 text-sm/[22px] text-muted sm:mt-0">{field.meaning}</dd>
            </div>
          ))}
        </dl>
      </DocSection>

      <DocSection id="formats" title="Formats">
        <DocList>
          <li>
            CSV starts with the header above, in that order, and follows RFC 4180: a field containing a
            comma, quote, CR or LF is quoted and embedded quotes are doubled. A null is an empty field,
            never the text <DocMono>null</DocMono>. Lines end with <DocMono>\n</DocMono> and the file
            ends with a trailing newline.
          </li>
          <li>
            JSON is an array of objects with the same keys; optional strings stay strings or{' '}
            <DocMono>null</DocMono>, <DocMono>status</DocMono> is a number or null,{' '}
            <DocMono>target_version</DocMono> is a number and <DocMono>duplicate</DocMono> is a boolean.
          </li>
          <li>
            Values are exported verbatim for fidelity - no spreadsheet-formula rewriting. The one
            derived field is <DocMono>bot</DocMono>; <DocMono>ua</DocMono> and{' '}
            <DocMono>device</DocMono> stay exactly as stored.
          </li>
        </DocList>
      </DocSection>

      <DocSection id="personal-data" title="Handle it as personal data">
        <p>
          The file is owner-only evidence, not a database backup. <DocMono>ua</DocMono> and{' '}
          <DocMono>referer</DocMono> can identify people, and the visitor hash rotates daily. Keep the
          file only as long as you need it, and open an export from an untrusted link with the same care
          as any untrusted spreadsheet.
        </p>
      </DocSection>
    </DocArticle>
  );
}
