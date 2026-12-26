import { Link } from 'react-router-dom';
import { DocArticle, DocList, DocMono, DocSection } from './doc-article';

export function PrivacyDocPage() {
  return (
    <DocArticle
      title="Privacy"
      description="What this instance stores about visitors and accounts, what it deliberately never stores, and how long each piece lives."
    >
      <DocSection id="short" title="The short version">
        <DocList>
          <li>No raw IP address is stored - not in the database, app logs or proxy logs.</li>
          <li>Visitor identity is a truncated HMAC with a salt that rotates daily.</li>
          <li>Hits live for the retention window, 30 days by default.</li>
          <li>Exports of hits are owner-only.</li>
        </DocList>
      </DocSection>

      <DocSection id="stored" title="What is stored">
        <DocList>
          <li>
            <strong className="font-semibold">Account</strong> - GitHub account id, login, display name
            and avatar URL.
          </li>
          <li>
            <strong className="font-semibold">Sessions</strong> - an HMAC of the session token plus its
            expiry. The cookie is <DocMono>repoint_session</DocMono>: HttpOnly, Secure in production,
            SameSite=Lax, with a 30-day sliding expiry (it dies after 30 days of inactivity, not 30 days
            after sign-in).
          </li>
          <li>
            <strong className="font-semibold">Links</strong> - the slug, its immutable target versions,
            the active target, health and expiry.
          </li>
          <li>
            <strong className="font-semibold">Hits</strong> - timestamp, method, path, status,
            user-agent, referer, a coarse device class, the bot label, the target version, the
            16-character visitor hash and the duplicate flag.
          </li>
          <li>
            <strong className="font-semibold">Audit events</strong> - repoints and admin resets, with
            the link and account they touched.
          </li>
        </DocList>
      </DocSection>

      <DocSection id="never" title="What is never stored">
        <DocList>
          <li>Raw IP addresses, anywhere - not even temporarily.</li>
          <li>Third-party analytics or advertising trackers.</li>
          <li>Tracking cookies beyond the session. The theme preference is kept in localStorage, not a cookie.</li>
        </DocList>
      </DocSection>

      <DocSection id="visitor" title="Visitor identity">
        <p>
          A visitor is identified by 16 hex characters of{' '}
          <DocMono>HMAC-SHA256(dailySalt, address + UA family)</DocMono>. The salt is derived from the
          UTC date and rotates at midnight, so the same person hashes differently each day and cannot be
          followed across days.
        </p>
        <p>
          The 30-second duplicate check is the only cross-midnight use: when its window spans midnight
          it derives the previous day&apos;s hash for the lookup, without storing it. That is also why
          unique visitors are a same-day approximation. More detail is in{' '}
          <Link to="/docs/analytics" className="text-accent underline underline-offset-4">
            Analytics
          </Link>
          .
        </p>
      </DocSection>

      <DocSection id="retention" title="Retention">
        <DocList>
          <li>
            A retention job runs at boot and every 24 hours and deletes hits older than{' '}
            <DocMono>RETENTION_DAYS</DocMono> (default 30). The cutoff is strict: a hit exactly that old
            is kept.
          </li>
          <li>Links, target versions and audit events survive their hits.</li>
          <li>
            Deleting a link cascades to its target versions and hits; its audit events survive detached,
            with the link reference set to null.
          </li>
        </DocList>
      </DocSection>

      <DocSection id="controls" title="Your controls">
        <DocList>
          <li>Delete a link you own.</li>
          <li>Export its hits as CSV or JSON - see <Link to="/docs/export" className="text-accent underline underline-offset-4">Raw export</Link>.</li>
          <li>Revoke one session or every other session from the Sessions page.</li>
          <li>For anything else, contact the operator of this instance.</li>
        </DocList>
      </DocSection>

      <DocSection id="operator" title="Who runs this instance">
        <p>
          Repoint is self-hosted: the operator of this deployment controls its data and is the contact
          for privacy requests. The reference deployment is run by the project maintainer; use{' '}
          <Link to="/docs/abuse" className="text-accent underline underline-offset-4">
            Abuse contact
          </Link>{' '}
          to reach them.
        </p>
      </DocSection>
    </DocArticle>
  );
}
