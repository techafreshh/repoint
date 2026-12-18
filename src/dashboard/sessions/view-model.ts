import type { SessionSummary } from '../../auth/session.js';
import { formatTimestamp } from '../format.js';

export type SessionsNotice = 'revoked' | 'others' | 'missing';

export interface SessionsNoticeViewModel {
  tone: 'success' | 'warning';
  title: string;
  detail: string;
}

export interface SessionItemViewModel {
  id: string;
  current: boolean;
  badgeClass: string;
  badgeLabel: string;
  actionLabel: string;
  createdAt: string;
  lastActiveAt: string;
  expiresAt: string;
}

export interface SessionsViewModel {
  items: SessionItemViewModel[];
  count: number;
  otherCount: number;
  notice: SessionsNoticeViewModel | null;
}

const NOTICES: Record<SessionsNotice, SessionsNoticeViewModel> = {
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

/** Templates receive labels and classes, never raw rows or copy decisions. */
export function toSessionsViewModel(
  sessions: SessionSummary[],
  notice?: SessionsNotice,
): SessionsViewModel {
  const items = sessions.map((session) => ({
    id: session.id,
    current: session.current,
    badgeClass: session.current ? 'badge badge-ok' : 'badge',
    badgeLabel: session.current ? 'This session' : 'Other session',
    actionLabel: session.current ? 'Sign out' : 'Revoke',
    createdAt: formatTimestamp(session.createdAt) ?? session.createdAt,
    lastActiveAt: formatTimestamp(session.lastActiveAt) ?? session.lastActiveAt,
    expiresAt: formatTimestamp(session.expiresAt) ?? session.expiresAt,
  }));
  return {
    items,
    count: items.length,
    otherCount: items.filter((item) => !item.current).length,
    notice: notice ? NOTICES[notice] : null,
  };
}
