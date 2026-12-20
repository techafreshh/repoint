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
    <section id="repoint" aria-labelledby="repoint-heading" className="min-w-0">
      <Card className="p-5 sm:p-6">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="min-w-0">
            <h2 id="repoint-heading" className="text-xl/[28px] font-semibold tracking-[-0.015em] text-ink">
              Repoint target
            </h2>
            <p className="mt-1 max-w-[64ch] text-sm/[22px] text-muted">
              The short URL stays the same. Every future visit goes to the new target, and the old version
              stays in the history.
            </p>
          </div>
          <p
            id="repoint-count"
            className="rounded-full border border-border bg-surface-2 px-3 py-1 font-mono text-[13px]/[18px] text-muted"
          >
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

        <form
          id="repoint-form"
          data-slug={link.slug}
          onSubmit={(event) => void submit(event)}
          noValidate
          className="mt-4 space-y-4"
        >
          <div className="flex flex-col gap-3 sm:flex-row sm:items-start">
            <div className="min-w-0 flex-1">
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
                placeholder="https://youtu.be/new-demo"
                value={targetUrl}
                onChange={(event) => setTargetUrl(event.target.value)}
                disabled={link.repointDisabled}
                errorId="repoint-target-error"
                className="font-mono"
                hint={
                  link.expired
                    ? link.repointDisabledReason
                    : link.limitReached
                      ? 'The free repoint limit is reached. Upgrading is not available yet.'
                      : 'http(s) URL, up to 2048 characters. It is checked before the swap.'
                }
              />
            </div>
            <div className="shrink-0 sm:pt-[26px]">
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
            </div>
          </div>

          {warning && (
            <div id="health-warning" role="alert">
              <Alert tone="warning" title="The new target did not check out">
                <p>
                  <span id="health-warning-code" className="font-mono">health_warning</span> - health:{' '}
                  <span id="health-warning-status" className="font-mono">{warning.status}</span>{' '}
                  <span id="health-warning-detail">{warning.detail}</span>
                </p>
                <label className="mt-3 flex items-start gap-2 text-sm/[22px] text-ink" htmlFor="confirm-warning">
                  <input
                    id="confirm-warning"
                    name="confirmWarning"
                    type="checkbox"
                    checked={confirmWarning}
                    onChange={(event) => setConfirmWarning(event.target.checked)}
                    className="mt-1 size-4 shrink-0 rounded accent-[var(--rb-accent)]"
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

          <p
            id="repoint-loading"
            role="status"
            className={pending ? 'text-[13px]/[18px] text-muted' : 'hidden'}
          >
            {warning ? 'Repointing…' : 'Checking the new target…'}
          </p>
        </form>
      </Card>
    </section>
  );
}
