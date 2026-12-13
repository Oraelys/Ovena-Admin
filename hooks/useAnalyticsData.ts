/**
 * hooks/useAnalyticsData.ts
 *
 *  - useAnalyticsResource: one request (sales-orders, operational-health).
 *  - useAnalyticsList: paginated (limit/offset), infinite scroll, refresh.
 *
 * Both refetch when `queryKey` changes and ignore responses from superseded
 * requests, so quickly switching periods can never show stale data.
 */

import { useAuth } from "@/context/AuthContext";
import { AnalyticsPage } from "@/types/analytics";
import { useCallback, useEffect, useRef, useState } from "react";

export function useAnalyticsResource<T>(
  queryKey: string,
  fetcher: (accessToken: string) => Promise<T>,
) {
  const { tokens } = useAuth();
  const fetcherRef = useRef(fetcher);
  fetcherRef.current = fetcher;
  const reqRef = useRef(0);

  const [data, setData] = useState<T | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const run = useCallback(async () => {
    if (!tokens?.accessToken) return;
    const id = ++reqRef.current;
    setLoading(true);
    setError(null);
    try {
      const res = await fetcherRef.current(tokens.accessToken);
      if (id === reqRef.current) setData(res);
    } catch (e: any) {
      if (id === reqRef.current) setError(e?.message ?? "Failed to load");
    } finally {
      if (id === reqRef.current) setLoading(false);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [queryKey, tokens]);

  useEffect(() => {
    run();
  }, [run]);

  return { data, loading, error, refetch: run };
}

interface ListOptions<T> {
  queryKey: string;
  pageSize: number;
  fetchPage: (
    accessToken: string,
    page: { limit: number; offset: number },
  ) => Promise<AnalyticsPage<T>>;
}

export function useAnalyticsList<T>({
  queryKey,
  pageSize,
  fetchPage,
}: ListOptions<T>) {
  const { tokens } = useAuth();
  const fetchRef = useRef(fetchPage);
  fetchRef.current = fetchPage;

  const reqRef = useRef(0);
  const offsetRef = useRef(0);
  const hasMoreRef = useRef(true);
  const busyRef = useRef(false);

  const [items, setItems] = useState<T[]>([]);
  const [count, setCount] = useState(0);
  const [loading, setLoading] = useState(true);
  const [loadingMore, setLoadingMore] = useState(false);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [hasMore, setHasMore] = useState(false);
  const [meta, setMeta] = useState<Record<string, any> | null>(null);

  const load = useCallback(
    async (mode: "reset" | "refresh" | "more") => {
      if (!tokens?.accessToken) return;
      if (mode === "more" && (busyRef.current || !hasMoreRef.current)) return;

      let id: number;
      if (mode === "more") {
        id = reqRef.current;
        setLoadingMore(true);
      } else {
        id = ++reqRef.current;
        offsetRef.current = 0;
        hasMoreRef.current = true;
        setLoadingMore(false);
        setError(null);
        if (mode === "refresh") {
          setRefreshing(true);
        } else {
          setLoading(true);
          setItems([]);
        }
      }

      busyRef.current = true;
      try {
        const page = await fetchRef.current(tokens.accessToken, {
          limit: pageSize,
          offset: offsetRef.current,
        });
        if (id !== reqRef.current) return;
        offsetRef.current += page.results.length;
        hasMoreRef.current = !!page.next && page.results.length > 0;
        setHasMore(hasMoreRef.current);
        setCount(page.count);
        if (mode !== "more") {
          const { results: _results, ...rest } = page as any;
          setMeta(rest);
        }
        setItems((prev) =>
          mode === "more" ? [...prev, ...page.results] : page.results,
        );
      } catch (e: any) {
        if (id === reqRef.current) setError(e?.message ?? "Failed to load");
      } finally {
        if (id === reqRef.current) {
          busyRef.current = false;
          setLoading(false);
          setLoadingMore(false);
          setRefreshing(false);
        }
      }
    },
    [tokens, pageSize],
  );

  useEffect(() => {
    load("reset");
  }, [queryKey, load]);

  return {
    items,
    count,
    meta,
    loading,
    loadingMore,
    refreshing,
    error,
    hasMore,
    loadMore: () => load("more"),
    refresh: () => load("refresh"),
    retry: () => load("reset"),
  };
}
