import { useCallback, useEffect, useState } from 'react';
import { api, ApiRequestError } from '../api/client';

export interface ApiState<T> {
  data: T | null;
  error: ApiRequestError | null;
  loading: boolean;
}

/**
 * One GET with loading/error state and a reload trigger. The path is the
 * dependency: changing filters (a new query string) refetches automatically.
 */
export function useApi<T>(path: string): ApiState<T> & { reload(): void } {
  const [state, setState] = useState<ApiState<T>>({ data: null, error: null, loading: true });
  const [nonce, setNonce] = useState(0);

  useEffect(() => {
    let alive = true;
    setState((current) => ({ ...current, loading: true }));
    api<T>(path)
      .then((data) => {
        if (alive) setState({ data, error: null, loading: false });
      })
      .catch((error: unknown) => {
        if (!alive) return;
        setState({
          data: null,
          error: error instanceof ApiRequestError ? error : new ApiRequestError(0, null),
          loading: false,
        });
      });
    return () => {
      alive = false;
    };
  }, [path, nonce]);

  const reload = useCallback(() => setNonce((value) => value + 1), []);
  return { ...state, reload };
}
