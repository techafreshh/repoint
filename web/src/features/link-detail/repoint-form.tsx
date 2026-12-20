import { useState, type FormEvent } from 'react';
import { api, ApiRequestError } from '../../api/client';
import type { LinkDetailResponse } from '../../api/types';
import { Alert, Button, Card, Field } from '../../components/ui/controls';

interface HealthWarning {
  status: string;
  detail: string;
}

const ERROR_COPY: Record<string, string> = {
  invalid_target: 'Target must be an http(s) URL of at most 2048 characters.',
  no_op: 'That is already the active target. Enter a different URL.',
  repoint_limit: 'The free repoint limit is reached. Upgrading is not available yet.',
  link_expired: 'This link has expired, so its target can no longer be changed.',
  rate_limited: 'Too many attempts. Try again later.',
};

export function RepointForm({
  link,
  onRepointed,
}: {
  link: LinkDetailResponse['link'];
  onRepointed(): void;
}) {
  const [targetUrl, setTargetUrl] = useState('');
  const [confirmWarning, setConfirmWarning] = useState(false);
  const [warning, setWarning] = useState<HealthWarning | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [pending, setPending] = useState(false);

  const submitLabel = link.expired
    ? 'Link expired'
    : link.limitReached
      ? 'Upgrade to repoint more'
      : 'Repoint target';

  async function submit(event: FormEvent) {
    event.preventDefault();
    if (pending || link.repointDisabled) return;
    setError(null);
    setPending(true);
    try {
      await api(`/api/links/${encodeURIComponent(link.slug)}/target`, {
        method: 'PATCH',
        body: { targetUrl: targetUrl.trim(), confirmWarning },
      });
      setTargetUrl('');
      setWarning(null);
      setConfirmWarning(false);
      onRepointed();
    } catch (caught) {
      const body = caught instanceof ApiRequestError ? caught.body : null;
      const code = body?.error ?? '';
      if (code === 'health_warning' && body?.health) {
        setWarning(body.health as HealthWarning);
        setConfirmWarning(false);
      } else {
        setError(
          code
            ? (ERROR_COPY[code] ?? `${code} - could not repoint the link. Try again.`)
            : 'network_error - the request did not reach the server. Check your connection and retry.',
        );
        // The allowance or expiry may have changed in another tab: re-read the
        // link so every count on the page reconciles with the server.
        if (code === 'repoint_limit' || code === 'link_expired') onRepointed();
      }
    } finally {
      setPending(false);
    }
  }

  return (
    <section id="repoint" aria-labelledby="repoint-heading" className="min-w-0 max-w-[720px]">
      <Card className="p-5 sm:p-6">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="min-w-0">
            <h2 id="repoint-heading" className="text-[20px]/[24px] font-[450] tracking-[-0.015em]">
              Repoint target
            </h2>
            <p className="mt-1 max-w-[60ch] text-[14px]/[20px] text-neutral-900/66 dark:text-neutral-100/66">
              The short URL stays the same. Every future visit goes to the new target.
            </p>
          </div>
          <p id="repoint-count" className="font-mono text-[14px]/[20px] text-neutral-900/66 dark:text-neutral-100/66">
            {link.repointsLeft === null
              ? 'Unlimited repoints'
              : `${link.repointsLeft} of ${link.repointLimit} repoints left`}
          </p>
        </div>

        {link.expired && (
          <div id="expired-notice" role="note" className="mt-4">
            <Alert tone="warning" title="Link expired">
              This link passed its expiry date, so it no longer redirects and its target can no longer
              be changed.
            </Alert>
          </div>
        )}

        {link.lastRepointWarning && !link.expired && (
          <div id="last-repoint-warning" role="note" className="mt-4">
            <Alert tone="warning" title="Last repoint">
              This is the final repoint on the free plan. Check the new target before you swap - there is
              no undo, only another repoint.
            </Alert>
          </div>
        )}

        <form id="repoint-form" data-slug={link.slug} onSubmit={(event) => void submit(event)} noValidate className="mt-4 space-y-4">
          <Field
            id="repoint-targetUrl"
            name="targetUrl"
            label="New target URL"
            type="url"
            required
            maxLength={2048}
            inputMode="url"
            autoComplete="url"
            spellCheck={false}
            placeholder="https://example.com/new-demo"
            value={targetUrl}
            onChange={(event) => setTargetUrl(event.target.value)}
            disabled={link.repointDisabled}
            errorId="repoint-target-error"
            hint={
              link.expired
                ? link.repointDisabledReason
                : link.limitReached
                  ? 'The free repoint limit is reached. Upgrading is not available yet.'
                  : 'http(s) URL, up to 2048 characters. It is checked before the swap.'
            }
          />

          {warning && (
            <div id="health-warning" role="alert">
              <Alert tone="warning" title="The new target did not check out">
                <p>
                  <span id="health-warning-code" className="font-mono">health_warning</span> - health:{' '}
                  <span id="health-warning-status" className="font-mono">{warning.status}</span>{' '}
                  <span id="health-warning-detail">{warning.detail}</span>
                </p>
                <label className="mt-3 flex items-start gap-2 text-[14px]/[20px]" htmlFor="confirm-warning">
                  <input
                    id="confirm-warning"
                    name="confirmWarning"
                    type="checkbox"
                    checked={confirmWarning}
                    onChange={(event) => setConfirmWarning(event.target.checked)}
                    className="mt-0.5 size-4 rounded border-neutral-900/32 accent-[var(--rb-accent)] dark:border-neutral-100/32"
                  />
                  <span>I understand the target may be unreachable and want to repoint anyway.</span>
                </label>
              </Alert>
            </div>
          )}

          {error && (
            <div id="repoint-error" role="alert">
              <Alert tone="danger">{error}</Alert>
            </div>
          )}

          <p id="repoint-loading" role="status" className={pending ? 'text-[14px]/[20px] text-neutral-900/66 dark:text-neutral-100/66' : 'hidden'}>
            {warning ? 'Repointing…' : 'Checking the new target…'}
          </p>

          <Button
            id="repoint-submit"
            type="submit"
            variant="primary"
            size="lg"
            disabled={link.repointDisabled || pending || (warning !== null && !confirmWarning)}
            aria-busy={pending}
            className="w-full sm:w-auto"
          >
            {submitLabel}
          </Button>
        </form>
      </Card>
    </section>
  );
}
