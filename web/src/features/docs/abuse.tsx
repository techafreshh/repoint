import { DocArticle, DocList, DocMono, DocSection } from './doc-article';

const ISSUES_URL = 'https://github.com/techafreshh/repoint/issues';

export function AbuseDocPage() {
  return (
    <DocArticle
      title="Abuse contact"
      description="Who to contact about a link that misleads, harasses or points somewhere harmful, and what can actually be done about it."
    >
      <DocSection id="contact" title="Who to contact">
        <p>
          The abuse contact for an instance is its operator - the person or team that deployed and
          controls it. On another instance, contact that operator, not the project maintainers.
        </p>
        <p>
          For the reference deployment, open an issue at{' '}
          <a
            href={ISSUES_URL}
            className="break-all text-accent underline underline-offset-4"
            rel="noreferrer"
          >
            {ISSUES_URL}
          </a>{' '}
          titled <DocMono>abuse: &lt;slug&gt;</DocMono>.
        </p>
      </DocSection>

      <DocSection id="include" title="What to include">
        <DocList>
          <li>The slug of the link.</li>
          <li>The target you were sent to.</li>
          <li>When it happened, and what happened.</li>
          <li>Any context or screenshots that help.</li>
        </DocList>
        <p>Do not share more personal data than the report needs.</p>
      </DocSection>

      <DocSection id="operator-can" title="What an operator can do">
        <DocList>
          <li>Investigate the link and every target version it has pointed at.</li>
          <li>Reset the owning account&apos;s limits.</li>
          <li>
            Act from the owner&apos;s account, or with a direct database statement on the instance.
          </li>
        </DocList>
        <p>
          There is no admin delete endpoint: deleting a link is an owner action (
          <DocMono>DELETE /api/links/:slug</DocMono>).
        </p>
      </DocSection>

      <DocSection id="cannot" title="What cannot be done">
        <p>
          No raw IP address exists, so a visitor cannot be traced by address. Only the link and its
          targets can be acted on.
        </p>
      </DocSection>

      <DocSection id="safety" title="Safety">
        <p>
          Targets are configured by link owners and are not scanned for malware or phishing. Do not
          enter credentials on a suspicious target. There is no guaranteed response time; the operator
          handles reports at their discretion.
        </p>
      </DocSection>
    </DocArticle>
  );
}
