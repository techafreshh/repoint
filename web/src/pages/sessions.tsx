import { useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { api, ApiRequestError } from '../api/client';
import type { SessionsResponse } from '../api/types';
import { Alert, Badge, Button, Card, EmptyState, PageHeader, Skeleton, cx } from '../components/ui/controls';
import { formatTimestamp } from '../lib/format';
import { useApi } from '../lib/use-api';
import { useMediaQuery } from '../lib/use-media-query';

type Notice = 'revoked' | 'others' | 'missing';

const NOTICES: Record<Notice, { tone: 'success' | 'warning'; title: string; detail: string }> = {
  revoked: {
    tone: 'success',
    title: 'Session revoked',
    detail: 'That browser is signed out and must sign in again.',
  },
  others: {
    tone: 'success',
    title: 'Other sessions signed out',
    detail: 'Only this browser stays signed in.',
  },
  missing: {
    tone: 'warning',
    title: 'Session not found',
    detail: 'It may have expired or already been revoked. The list below is current.',
  },
};

function isNotice(value: string | null): value is Notice {
  return value === 'revoked' || value === 'others' || value === 'missing';
}

/** Live sessions for the account, each revocable, plus revoke-everything-else. */
export function SessionsPage() {
  const navigate = useNavigate();
  const [searchParams, setSearchParams] = useSearchParams();
  const sessions = useApi<SessionsResponse>('/api/account/sessions');
  const [error, setError] = useState<string | null>(null);
  const [pending, setPending] = useState(false);
  const wide = useMediaQuery('(min-width: 640px)');

  const noticeParam = searchParams.get('notice');
  const notice = isNotice(noticeParam) ? NOTICES[noticeParam] : null;

  async function revoke(id: string): Promise<void> {
    if (pending) return;
    setPending(true);
    setError(null);
    try {
      const result = await api<{ revoked: boolean; current: boolean }>(
        `/api/account/sessions/${id}/revoke`,
        { method: 'POST' },
      );
      if (result.current) {
        navigate('/');
        return;
      }
      setSearchParams({ notice: 'revoked' });
      sessions.reload();
    } catch (caught) {
      setError(
        caught instanceof ApiRequestError && caught.body?.error === 'rate_limited'
          ? 'Too many session changes. Wait a moment, then try again.'
          : 'Session revoke failed - nothing changed. Try again.',
      );
    } finally {
      setPending(false);
    }
  }

  async function revokeOthers(): Promise<void> {
    if (pending) return;
    setPending(true);
    setError(null);
    try {
      await api('/api/account/sessions/revoke-others', { method: 'POST' });
      setSearchParams({ notice: 'others' });
      sessions.reload();
    } catch (caught) {
      setError(
        caught instanceof ApiRequestError && caught.body?.error === 'rate_limited'
          ? 'Too many session changes. Wait a moment, then try again.'
          : 'Signing out other sessions failed - nothing changed. Try again.',
      );
    } finally {
      setPending(false);
    }
  }

  const data = sessions.data;

  return (
    <div className="mx-auto w-full max-w-[1120px] px-4 py-8 sm:px-6 sm:py-10">
      <PageHeader
        eyebrow="Account"
        title="Sessions"
        description="Every signed-in browser is a session. Revoking one signs that browser out immediately; this browser stays signed in unless you revoke it."
      />

      {notice && (
        <div className="mt-6">
          <Alert tone={notice.tone} role={notice.tone === 'warning' ? 'alert' : 'status'} title={notice.title}>
            {notice.detail}
          </Alert>
        </div>
      )}

      {error && (
        <div className="mt-6">
          <Alert tone="danger" role="alert">{error}</Alert>
        </div>
      )}

      <section aria-labelledby="sessions-heading" className="mt-8 min-w-0">
        <div className="flex flex-wrap items-baseline justify-between gap-2">
          <h2 id="sessions-heading" className="text-xl/[28px] font-semibold tracking-[-0.015em] text-ink">
            Active sessions
            {data && <span className="ml-2 font-mono text-sm font-normal text-muted">{data.count}</span>}
          </h2>
        </div>

        {sessions.error ? (
          <div className="mt-3">
            <Alert tone="danger" role="alert" title="Could not load sessions">
              Reload the page to try again.
            </Alert>
          </div>
        ) : !data ? (
          <Card className="mt-3 space-y-3 p-5">
            <Skeleton className="h-3.5 w-1/3" />
            <Skeleton className="h-3 w-2/3" />
            <Skeleton className="h-3 w-1/4" />
          </Card>
        ) : data.count === 0 ? (
          <div className="mt-3">
            <EmptyState
              title="No active sessions"
              description="Nothing is signed in for this account. Sign in again to get a new session."
              action={
                <a href="/login" className="text-sm font-medium text-accent underline underline-offset-4">
                  Sign in
                </a>
              }
            />
          </div>
        ) : (
          <Card className="mt-3 overflow-hidden">
            {wide ? (
              <table className="w-full text-left text-sm/[20px]">
                <caption className="sr-only">Active sessions for your account</caption>
                <thead>
                  <tr className="border-b border-border bg-surface-2/60 text-[12px]/[16px] tracking-[0.04em] text-muted uppercase">
                    <th scope="col" className="px-4 py-2.5 font-medium">Session</th>
                    <th scope="col" className="px-4 py-2.5 font-medium">Signed in</th>
                    <th scope="col" className="px-4 py-2.5 font-medium">Last active</th>
                    <th scope="col" className="px-4 py-2.5 font-medium">Expires</th>
                    <th scope="col" className="px-4 py-2.5 text-right font-medium">Action</th>
                  </tr>
                </thead>
                <tbody>
                  {data.items.map((item) => (
                    <tr
                      key={item.id}
                      data-session-row
                      data-current={item.current}
                      className="border-b border-border last:border-b-0"
                    >
                      <td className="px-4 py-3.5">
                        {item.current ? <Badge tone="ok">This session</Badge> : <Badge>Other session</Badge>}
                      </td>
                      <td className="px-4 py-3.5 font-mono text-[13px]/[18px] break-all text-muted">
                        {formatTimestamp(item.createdAt)}
                      </td>
                      <td className="px-4 py-3.5 font-mono text-[13px]/[18px] break-all text-muted">
                        {formatTimestamp(item.lastActiveAt)}
                      </td>
                      <td className="px-4 py-3.5 font-mono text-[13px]/[18px] break-all text-muted">
                        {formatTimestamp(item.expiresAt)}
                      </td>
                      <td className="px-4 py-3.5 text-right">
                        <Button
                          variant={item.current ? 'ghost' : 'secondary'}
                          disabled={pending}
                          onClick={() => void revoke(item.id)}
                        >
                          {item.current ? 'Sign out' : 'Revoke'}
                        </Button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            ) : (
              <ul className="divide-y divide-border">
              {data.items.map((item) => (
                <li
                  key={item.id}
                  data-session-row
                  data-current={item.current}
                  className="min-w-0 p-4"
                >
                  <div className="flex items-center justify-between gap-2">
                    {item.current ? <Badge tone="ok">This session</Badge> : <Badge>Other session</Badge>}
                    <Button
                      variant={item.current ? 'ghost' : 'secondary'}
                      disabled={pending}
                      onClick={() => void revoke(item.id)}
                    >
                      {item.current ? 'Sign out' : 'Revoke'}
                    </Button>
                  </div>
                  <dl className="mt-3 grid grid-cols-[auto_1fr] gap-x-3 gap-y-1 text-[13px]/[18px]">
                    <dt className="text-muted">Signed in</dt>
                    <dd className="font-mono break-all">{formatTimestamp(item.createdAt)}</dd>
                    <dt className="text-muted">Last active</dt>
                    <dd className="font-mono break-all">{formatTimestamp(item.lastActiveAt)}</dd>
                    <dt className="text-muted">Expires</dt>
                    <dd className="font-mono break-all">{formatTimestamp(item.expiresAt)}</dd>
                  </dl>
                </li>
              ))}
              </ul>
            )}
          </Card>
        )}

        <div className={cx('mt-4', data && data.otherCount === 0 && 'opacity-70')}>
          <Button
            variant="secondary"
            disabled={pending || !data || data.otherCount === 0}
            aria-describedby="revoke-others-hint"
            onClick={() => void revokeOthers()}
          >
            Sign out other sessions
          </Button>
          <p id="revoke-others-hint" className="mt-1.5 text-[13px]/[18px] text-muted">
            {!data || data.otherCount === 0
              ? 'No other sessions are signed in.'
              : 'Signs out every browser except this one.'}
          </p>
        </div>
      </section>
    </div>
  );
}
