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
 * Optional SERVER-SIDE search: pass `searchFetcher(token, query)` and call
 * `setSearch(text)`. After a short pause the fetcher runs and its rows appear
 * in `searchItems` (separate from `items`, so the hub's counts never shrink
 * to a search). The fetcher returns `null` when the query isn't something the
 * server can filter on (these endpoints only document exact filters such as
 * user_id) — `searchItems` is then null and the screen matches text locally
 * over the already-loaded rows. Stale responses are discarded.
 *
 * `refresh()` re-fetches without blanking the rows already on screen —
 * `loading` is only true for the first load, `refreshing` for later ones —
 * and returns once the request settles. A failed REFRESH keeps the old rows
 * and sets `error`; a failed FIRST load leaves the list empty with `error`.
 */

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useDebouncedValue } from '@/hooks/useDebouncedValue';
import { SEARCH_DEBOUNCE_MS } from '@/services/searchConfig';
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
  /** Server-side search results, or null when no search is active / the
   *  query can't be searched on the server (match locally instead). */
  searchItems: T[] | null;
  /** True from the first keystroke until the search results are in. */
  searching: boolean;
  setSearch: (query: string) => void;
}

export function useEnforcementList<T>(
  fetcher: (accessToken: string) => Promise<T[]>,
  label: string,
  searchFetcher?: (accessToken: string, query: string) => Promise<T[] | null>,
): EnforcementList<T> {
  const { tokens, isAuthenticated } = useAuth();

  const [items, setItems] = useState<T[]>([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [loaded, setLoaded] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const tokenRef = useRef<string | undefined>(tokens?.accessToken);
  const fetcherRef = useRef(fetcher);
  const searchFetcherRef = useRef(searchFetcher);
  const searchReqRef = useRef(0);
  const [search, setSearch] = useState('');
  const typedSearch = search.trim();
  const debouncedSearch = useDebouncedValue(typedSearch, SEARCH_DEBOUNCE_MS);
  const [searchItems, setSearchItems] = useState<T[] | null>(null);
  const [searchInFlight, setSearchInFlight] = useState(false);

  // Keep the refs current (declared BEFORE the effects below that read them,
  // so they run first on every commit).
  useEffect(() => {
    tokenRef.current = tokens?.accessToken;
    fetcherRef.current = fetcher;
    searchFetcherRef.current = searchFetcher;
  });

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

  // Server-side search, once the admin pauses typing.
  useEffect(() => {
    const id = ++searchReqRef.current;
    const fn = searchFetcherRef.current;
    const token = tokenRef.current;
    if (!debouncedSearch || !fn || !token) {
      setSearchItems(null);
      setSearchInFlight(false);
      return;
    }
    setSearchInFlight(true);
    fn(token, debouncedSearch)
      .then((rows) => {
        if (id === searchReqRef.current) setSearchItems(rows);
      })
      .catch((err) => {
        console.error(`[useEnforcementList] ❌ ${label} search:`, err instanceof Error ? err.message : err);
        if (id === searchReqRef.current) setSearchItems(null); // fall back to local matching
      })
      .finally(() => {
        if (id === searchReqRef.current) setSearchInFlight(false);
      });
  }, [debouncedSearch, label]);

  const searching = typedSearch !== debouncedSearch || searchInFlight;

  // Memoized so the provider's context value only changes when data does.
  return useMemo(
    () => ({ items, loading, refreshing, loaded, error, refresh, searchItems, searching, setSearch }),
    [items, loading, refreshing, loaded, error, refresh, searchItems, searching],
  );
}
