import { createContext, useCallback, useContext, useEffect, useState, type ReactNode } from 'react';
import { api, setCsrfToken } from '../api/client';
import type { MeResponse } from '../api/types';

interface SessionState {
  me: MeResponse | null;
  loading: boolean;
  refresh(): Promise<void>;
}

const SessionContext = createContext<SessionState | null>(null);

/**
 * Boots from GET /api/me: identity, the CSRF token and the shell flags.
 * The server already guards the document routes, so a null user here means a
 * public page, not an access failure.
 */
export function SessionProvider({ children }: { children: ReactNode }) {
  const [me, setMe] = useState<MeResponse | null>(null);
  const [loading, setLoading] = useState(true);

  const refresh = useCallback(async () => {
    const next = await api<MeResponse>('/api/me');
    setCsrfToken(next.csrfToken);
    setMe(next);
  }, []);

  useEffect(() => {
    let alive = true;
    api<MeResponse>('/api/me')
      .then((next) => {
        if (!alive) return;
        setCsrfToken(next.csrfToken);
        setMe(next);
      })
      .catch(() => {
        if (alive) setMe(null);
      })
      .finally(() => {
        if (alive) setLoading(false);
      });
    return () => {
      alive = false;
    };
  }, []);

  return (
    <SessionContext.Provider value={{ me, loading, refresh }}>{children}</SessionContext.Provider>
  );
}

export function useSession(): SessionState {
  const value = useContext(SessionContext);
  if (!value) throw new Error('useSession outside SessionProvider');
  return value;
}
