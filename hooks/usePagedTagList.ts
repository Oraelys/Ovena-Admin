/**
 * hooks/usePagedTagList.ts
 *
 * An offset-paginated list from a tags endpoint (global tags, tag groups) —
 * also used for withdrawals, whose rows have string (UUID) ids —
 * with SERVER-SIDE search: the typed text is sent to the endpoint after a
 * short pause and the list reloads from the first page, so a tag on a page
 * that was never loaded can still be found. Scrolling to the end loads the
 * next page (`loadMore`).
 *
 *   const list = usePagedTagList(fetchGlobalTags, 'global tags', query);
 *
 * - Responses from a superseded search / refresh are discarded, so a slow
 *   earlier request can never overwrite a newer one.
 * - The access token is read through a ref: it rotates every few minutes and
 *   must not reset the list (or the admin's scroll and search).
 * - `searchPending` is true from the first keystroke until the matching
 *   results are in — screens show skeleton rows for it.
 * - ⚠️ `?search=` is the DRF default name and is not in the Swagger entries —
 *   see TAG_SEARCH_PARAM in services/tagsApi.ts.
 */

import { useCallback, useEffect, useRef, useState } from 'react';

import { useAuth } from '@/context/AuthContext';
import { ListParams } from '@/services/tagsApi';
import { TagPage } from '@/types/tags';

const PAGE_SIZE = 20;
const SEARCH_DEBOUNCE_MS = 400;

function mergeById<T extends { id: number | string }>(prev: T[], incoming: T[]): T[] {
  const seen = new Set(prev.map((r) => r.id));
  const merged = [...prev];
  for (const row of incoming) {
    if (!seen.has(row.id)) {
      merged.push(row);
      seen.add(row.id);
    }
  }
  return merged;
}

export function usePagedTagList<T extends { id: number | string }>(
  fetchPage: (accessToken: string, params: ListParams) => Promise<TagPage<T>>,
  label: string,
  search: string = '',
) {
  const { tokens, isAuthenticated } = useAuth();

  const typed = search.trim();
  const [debounced, setDebounced] = useState(typed);
  useEffect(() => {
    const id = setTimeout(() => setDebounced(typed), SEARCH_DEBOUNCE_MS);
    return () => clearTimeout(id);
  }, [typed]);
  const searchPending = typed !== debounced;

  const [items, setItems] = useState<T[]>([]);
  const [count, setCount] = useState(0);
  const [loading, setLoading] = useState(true);
  const [loadingMore, setLoadingMore] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [hasMore, setHasMore] = useState(false);

  const tokenRef = useRef<string | undefined>(tokens?.accessToken);
  const fetchRef = useRef(fetchPage);
  useEffect(() => {
    tokenRef.current = tokens?.accessToken;
    fetchRef.current = fetchPage;
  });

  const requestRef = useRef(0);
  const inFlightRef = useRef(false);
  const shownSearchRef = useRef('');

  const load = useCallback(
    async (offset: number, append: boolean) => {
      const token = tokenRef.current;
      if (!token) return;
      if (append && inFlightRef.current) return;

      const requestId = ++requestRef.current;
      inFlightRef.current = true;

      if (append) {
        setLoadingMore(true);
      } else {
        // A new search shows its own results, not the previous query's rows.
        if (shownSearchRef.current !== debounced) {
          shownSearchRef.current = debounced;
          setItems([]);
          setCount(0);
          setHasMore(false);
        }
        setLoadingMore(false);
        setLoading(true);
      }
      setError(null);

      try {
        const page = await fetchRef.current(token, { limit: PAGE_SIZE, offset, search: debounced });
        if (requestId !== requestRef.current) return; // superseded
        setItems((prev) => (append ? mergeById(prev, page.results) : page.results));
        setCount(page.count);
        setHasMore(!!page.next && page.results.length > 0);
      } catch (err) {
        if (requestId !== requestRef.current) return;
        const message = err instanceof Error ? err.message : `Failed to load ${label}`;
        console.error(`[usePagedTagList] ❌ ${label}:`, message);
        setError(message);
      } finally {
        if (requestId === requestRef.current) {
          if (append) setLoadingMore(false);
          else setLoading(false);
          inFlightRef.current = false;
        }
      }
    },
    [debounced, label],
  );

  // On mount, and again whenever the (debounced) search changes.
  useEffect(() => {
    if (isAuthenticated) load(0, false);
  }, [isAuthenticated, load]);

  const loadMore = useCallback(() => {
    if (!hasMore || loading || loadingMore) return;
    load(items.length, true);
  }, [hasMore, loading, loadingMore, items.length, load]);

  const refresh = useCallback(() => load(0, false), [load]);

  return { items, count, loading, loadingMore, error, hasMore, loadMore, refresh, searchPending };
}
