import { Link } from 'react-router-dom';
import { DocArticle, DocList, DocMono, DocSection } from './doc-article';

export function AnalyticsDocPage() {
  return (
    <DocArticle
      title="Analytics"
      description="How Repoint turns the append-only hit log into the numbers on the dashboard and the link detail page - and where those numbers stop being evidence."
    >
      <DocSection id="click" title="A click is a request, not a viewer">
        <p>
          One hit is one HTTP request that reached the redirect
          (<DocMono>GET</DocMono> or <DocMono>HEAD /:slug</DocMono>), answered with a{' '}
          <DocMono>302</DocMono> - or a <DocMono>410</DocMono> when the link was expired or removed. It
          does not prove that a person opened the target, let alone watched it.
        </p>
      </DocSection>

      <DocSection id="limits" title="What the numbers cannot prove">
        <DocList>
          <li>A click is not a view. A video may never have been played.</li>
          <li>
            The user-agent is self-reported: bots can look human and humans can look like bots. Bot
            labels are best-effort, never authoritative.
          </li>
          <li>In-app browsers and chat previews fetch links with no human involved.</li>
          <li>
            Chat platforms cache previews outside server control, so a preview may still show the old
            title after a swap even though the click goes to the new target.
          </li>
          <li>
            Without raw IP addresses, “unique visitor” is only a same-day approximation: the
            visitor salt rotates at UTC midnight, so the same person hashes differently each day and
            cross-day uniques are not computable. The 30-second duplicate check is the one exception:
            across midnight it derives the previous day&apos;s hash for the lookup only, never stored,
            logged or exported.
          </li>
          <li>
            A raw hit keeps the user-agent and referer for the retention window. See{' '}
            <Link to="/docs/privacy" className="text-accent underline underline-offset-4">
              Privacy
            </Link>{' '}
            for what is stored.
          </li>
        </DocList>
      </DocSection>

      <DocSection id="categories" title="Human, bot, duplicate">
        <p>The three categories partition the raw log. Bot wins first: a bot that repeats is a bot, never a duplicate.</p>
        <DocList>
          <li>
            <strong className="font-semibold">Human</strong> - neither bot-classified nor a 30-second
            repeat.
          </li>
          <li>
            <strong className="font-semibold">Bot</strong> - a named crawler or preview rule matched, or
            the device classifier recognized a non-browser client such as curl, wget or headless
            Chrome. Both show the rule name, and <DocMono>unlabeled</DocMono> for a device-classified
            bot with no name. For a non-bot the raw table says <DocMono>Human</DocMono>, while the
            export leaves the field empty.
          </li>
          <li>
            <strong className="font-semibold">Duplicate</strong> - the same visitor hash and link
            within 30 seconds of an earlier hit; across UTC midnight the previous day&apos;s hash also
            counts.
          </li>
        </DocList>
        <p>
          The raw hit is always written. A bot or duplicate label changes how a row is counted; it
          never deletes it.
        </p>
      </DocSection>

      <DocSection id="buckets" title="Buckets and target versions">
        <DocList>
          <li>Ranges up to 48 hours are bucketed hourly, longer ranges daily, always in UTC.</li>
          <li>Buckets are gap-filled: a quiet hour is a zero, not a straight line between distant hits.</li>
          <li>
            Each target version is a marker labeled <DocMono>v1</DocMono>, <DocMono>v2</DocMono> and so
            on, placed where that version went live. The table view keeps every bucket.
          </li>
        </DocList>
      </DocSection>

      <DocSection id="filters" title="Filters">
        <DocList>
          <li>
            <DocMono>from</DocMono> and <DocMono>to</DocMono> are UTC instants; date-only{' '}
            <DocMono>to</DocMono> covers the whole UTC day.
          </li>
          <li>
            <DocMono>kind</DocMono> is <DocMono>human</DocMono> (the default), <DocMono>bot</DocMono> or{' '}
            <DocMono>all</DocMono>; <DocMono>version</DocMono> narrows to one target version.
          </li>
          <li>
            The default range is the data extent clamped to 366 days. When the cap hides older hits,
            the page says <em>Showing the last year only</em>.
          </li>
          <li>
            A reversed range, a range longer than 366 days or an unknown kind or version is rejected
            with an inline error while the rest of the page keeps working.
          </li>
          <li>
            A filter that matches nothing is not an empty link: the summary shows zeros, the chart
            keeps its axes and a note explains the zeros.
          </li>
          <li>
            The summary is never filtered by kind - it always shows human, bot and duplicate totals for
            the selected range and version. <DocMono>kind</DocMono> only chooses which series the chart
            draws.
          </li>
        </DocList>
      </DocSection>

      <DocSection id="export" title="Where to get the whole log">
        <p>
          The chart is a view; the raw log is the evidence. The raw-hit table shows the latest window,
          while{' '}
          <Link to="/docs/export" className="text-accent underline underline-offset-4">
            Raw export
          </Link>{' '}
          explains how to download every filtered row as CSV or JSON.
        </p>
      </DocSection>
    </DocArticle>
  );
}
