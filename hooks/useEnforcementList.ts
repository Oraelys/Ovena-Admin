/**
 * hooks/useEnforcementList.ts
 *
 * One list of enforcement rows (penalties, suspensions, identity bans or
 * appeals), loaded in full: the fetcher follows `next` itself (see
 * fetchEnforcementRows in appDataApi.ts), so this hook only tracks
 * loading / error state and offers refresh().
 *
 * Fetches once when the hook mounts (and the admin is signed in). The access
 * token is read through a ref on purpose: it rotates every 5 minutes, and
 * depending on it directly would refetch every list on each rotation.
 *
 * `refresh()` re-fetches without blanking the rows already on screen —
 * `loading` is only true for the first load, `refreshing` for later ones —
 * and returns once the request settles. A failed REFRESH keeps the old rows
 * and sets `error`; a failed FIRST load leaves the list empty with `error`.
 */

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useAuth } from '@/context/AuthContext';
import { AppDataApiError } from '@/services/appDataApi';

export interface EnforcementList<T> {
  items: T[];
  /** True until the first fetch settles. */
  loading: boolean;
  /** True while a later refresh() is running. */
  refreshing: boolean;
  /** True once at least one fetch has succeeded. */
  loaded: boolean;
  error: string | null;
  refresh: () => Promise<void>;
}

export function useEnforcementList<T>(
  fetcher: (accessToken: string) => Promise<T[]>,
  label: string,
): EnforcementList<T> {
  const { tokens, isAuthenticated } = useAuth();

  const [items, setItems] = useState<T[]>([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [loaded, setLoaded] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const tokenRef = useRef<string | undefined>(tokens?.accessToken);
  tokenRef.current = tokens?.accessToken;
  const fetcherRef = useRef(fetcher);
  fetcherRef.current = fetcher;
  const inFlightRef = useRef<Promise<void> | null>(null);
  const loadedRef = useRef(false);
  const mountedRef = useRef(true);

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
    };
  }, []);

  const refresh = useCallback((): Promise<void> => {
    const token = tokenRef.current;
    if (!token) return Promise.resolve();
    // Share one request between overlapping callers (pull-to-refresh while
    // the first load is still running, an action's follow-up refresh …).
    if (inFlightRef.current) return inFlightRef.current;

    if (loadedRef.current) setRefreshing(true);
    const run = (async () => {
      try {
        const rows = await fetcherRef.current(token);
        if (!mountedRef.current) return;
        setItems(rows);
        setError(null);
        loadedRef.current = true;
        setLoaded(true);
      } catch (err) {
        const message = err instanceof Error ? err.message : `Failed to load ${label}`;
        console.error(`[useEnforcementList] ❌ ${label}:`, message);
        if (mountedRef.current) {
          setError(err instanceof AppDataApiError ? err.message : message);
        }
      } finally {
        inFlightRef.current = null;
        if (mountedRef.current) {
          setLoading(false);
          setRefreshing(false);
        }
      }
    })();
    inFlightRef.current = run;
    return run;
  }, [label]);

  useEffect(() => {
    if (isAuthenticated) refresh();
  }, [isAuthenticated, refresh]);

  // Memoized so the provider's context value only changes when data does.
  return useMemo(
    () => ({ items, loading, refreshing, loaded, error, refresh }),
    [items, loading, refreshing, loaded, error, refresh],
  );
}
