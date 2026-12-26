/**
 * hooks/useSupportTickets.ts
 *
 * Drives the Support Hub inbox against supportActionsApi.fetchSupportTickets.
 *
 * Two distinct refresh paths:
 *  - refresh()       → full reset (pull-to-refresh): loading spinner,
 *                       offset back to 0, list replaced entirely.
 *  - silentRefresh()  → background poll (every 60s): re-fetches page 0
 *                       ONLY, merges any new/changed rows into the existing
 *                       list by id, and never touches loading state or the
 *                       nextOffsetRef pagination cursor — so it can't yank
 *                       the list out from under someone scrolled further
 *                       down or reset their loaded pages.
 *
 * Search is SERVER-SIDE: useSupportTickets(search) sends the typed text
 * (debounced) to the list endpoint and reloads from offset 0, so tickets on
 * unloaded pages are found. While a search is active the background poll is
 * paused (its page 0 would be the UNFILTERED list), and responses from a
 * superseded search are discarded. See services/searchConfig.ts.
 */

import { useAuth } from "@/context/AuthContext";
import { useDebouncedValue } from "@/hooks/useDebouncedValue";
import { fetchSupportTickets } from "@/services/actionsApi";
import {
  normalizeSearch,
  SEARCH_DEBOUNCE_MS,
  warnIfSearchIgnored,
} from "@/services/searchConfig";
import { OwnerRole, SupportTicket } from "@/types/appData";
import { useCallback, useEffect, useRef, useState } from "react";

const PAGE_SIZE = 20;
const MIN_VISIBLE_WHEN_FILTERED = 10;
const SILENT_REFRESH_INTERVAL_MS = 60_000; // 1 minute
const LOG_TAG = "[useSupportTickets]";

export type OwnerRoleFilter = "all" | OwnerRole;

export function useSupportTickets(search: string = "") {
  const { tokens } = useAuth();

  const [tickets, setTickets] = useState<SupportTicket[]>([]);
  const [ownerRoleFilter, setOwnerRoleFilter] =
    useState<OwnerRoleFilter>("all");
  const [loading, setLoading] = useState(true);
  const [loadingMore, setLoadingMore] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [totalCount, setTotalCount] = useState(0);
  const [hasMore, setHasMore] = useState(true);

  const typed = normalizeSearch(search);
  const debouncedSearch = useDebouncedValue(typed, SEARCH_DEBOUNCE_MS);
  /** True from the first keystroke until the matching results are in. */
  const searchPending = typed !== debouncedSearch;

  // Token read via a ref so its rotation doesn't reload the inbox; `hasToken`
  // still re-runs the initial load the moment a token first exists.
  const hasToken = !!tokens?.accessToken;
  const tokenRef = useRef<string | undefined>(tokens?.accessToken);
  useEffect(() => {
    tokenRef.current = tokens?.accessToken;
  }, [tokens]);

  const nextOffsetRef = useRef(0);
  const hasMoreRef = useRef(true);
  const inFlightRef = useRef(false);
  const requestRef = useRef(0);
  const shownSearchRef = useRef("");
  const unfilteredCountRef = useRef<number | null>(null);

  const fetchPage = useCallback(
    async (offset: number, replace: boolean) => {
      const token = tokenRef.current;
      if (!token) return;
      const requestId = ++requestRef.current;
      inFlightRef.current = true;
      try {
        console.log(
          `${LOG_TAG} 🌐 Fetching tickets — limit=${PAGE_SIZE} offset=${offset}${debouncedSearch ? ` search="${debouncedSearch}"` : ""}`,
        );
        const page = await fetchSupportTickets(token, {
          limit: PAGE_SIZE,
          offset,
          search: debouncedSearch,
        });
        if (requestId !== requestRef.current) return; // superseded

        hasMoreRef.current = !!page.next;
        setHasMore(hasMoreRef.current);
        nextOffsetRef.current = offset + PAGE_SIZE;
        setTotalCount(page.count);

        if (!debouncedSearch) unfilteredCountRef.current = page.count;
        else warnIfSearchIgnored(LOG_TAG, debouncedSearch, unfilteredCountRef.current, page.count);

        setTickets((prev) => {
          const base = replace ? [] : prev;
          const seen = new Set(base.map((t) => t.id));
          const merged = [...base];
          for (const t of page.results) {
            if (!seen.has(t.id)) {
              merged.push(t);
              seen.add(t.id);
            }
          }
          return merged;
        });

        console.log(
          `${LOG_TAG} ✅ Page loaded (${page.results.length} rows, hasMore=${hasMoreRef.current})`,
        );
        setError(null);
      } catch (err: any) {
        if (requestId !== requestRef.current) return;
        console.error(
          `${LOG_TAG} ❌ Failed to load tickets:`,
          err.message ?? err,
        );
        setError(err.message ?? "Failed to load support tickets");
      } finally {
        if (requestId === requestRef.current) inFlightRef.current = false;
      }
    },
    [debouncedSearch],
  );

  // Initial load, and again whenever the (debounced) search changes.
  useEffect(() => {
    if (!hasToken) return;
    // A new search shows its own results, not the previous query's rows.
    if (shownSearchRef.current !== debouncedSearch) {
      shownSearchRef.current = debouncedSearch;
      setTickets([]);
      setTotalCount(0);
    }
    setLoading(true);
    setLoadingMore(false);
    nextOffsetRef.current = 0;
    hasMoreRef.current = true;
    let cancelled = false;
    fetchPage(0, true).finally(() => {
      if (!cancelled) setLoading(false);
    });
    return () => {
      cancelled = true;
    };
  }, [hasToken, fetchPage, debouncedSearch]);

  const loadMore = useCallback(async () => {
    if (inFlightRef.current || !hasMoreRef.current || loading) return;
    setLoadingMore(true);
    await fetchPage(nextOffsetRef.current, false);
    setLoadingMore(false);
  }, [fetchPage, loading]);

  const refresh = useCallback(async () => {
    setLoading(true);
    nextOffsetRef.current = 0;
    hasMoreRef.current = true;
    await fetchPage(0, true);
    setLoading(false);
  }, [fetchPage]);

  /**
   * Background poll — fetches page 0 and merges new rows in WITHOUT
   * resetting loading state, offset cursor, or dropping already-loaded
   * pages. New tickets that arrived since the last fetch get appended;
   * existing ones are left as-is (their content isn't re-merged/patched
   * here, since the ticket list endpoint doesn't return per-row change
   * timestamps to diff against).
   *
   * Paused while a search is active: page 0 of the unfiltered list would
   * pour non-matching tickets into the search results.
   */
  const silentRefresh = useCallback(async () => {
    const token = tokenRef.current;
    if (!token || inFlightRef.current || debouncedSearch) return;
    inFlightRef.current = true;
    try {
      console.log(`${LOG_TAG} 🔁 Silent refresh (background poll)`);
      const page = await fetchSupportTickets(token, {
        limit: PAGE_SIZE,
        offset: 0,
      });
      setTotalCount(page.count);

      setTickets((prev) => {
        const seen = new Set(prev.map((t) => t.id));
        const newOnes = page.results.filter((t) => !seen.has(t.id));
        if (newOnes.length === 0) return prev;
        console.log(
          `${LOG_TAG} 🆕 Silent refresh found ${newOnes.length} new ticket(s)`,
        );
        return [...newOnes, ...prev];
      });
    } catch (err: any) {
      // Silent by design — a failed background poll shouldn't surface an
      // error banner over whatever the admin is currently looking at.
      console.warn(
        `${LOG_TAG} ⚠️ Silent refresh failed (ignored):`,
        err.message ?? err,
      );
    } finally {
      inFlightRef.current = false;
    }
  }, [debouncedSearch]);

  /** Patch one row in place (after assign / close / reopen succeed). */
  const patchTicket = useCallback(
    (id: string, patch: Partial<SupportTicket>) => {
      setTickets((prev) =>
        prev.map((t) => (t.id === id ? { ...t, ...patch } : t)),
      );
    },
    [],
  );

  // 1-minute background refresh
  useEffect(() => {
    if (!hasToken) return;
    const interval = setInterval(() => {
      silentRefresh();
    }, SILENT_REFRESH_INTERVAL_MS);
    return () => clearInterval(interval);
  }, [hasToken, silentRefresh]);

  const filteredTickets =
    ownerRoleFilter === "all"
      ? tickets
      : tickets.filter((t) => t.owner_role === ownerRoleFilter);

  useEffect(() => {
    if (loading || loadingMore || inFlightRef.current) return;
    if (!hasMoreRef.current) return;
    if (ownerRoleFilter === "all") return;
    if (filteredTickets.length >= MIN_VISIBLE_WHEN_FILTERED) return;

    console.log(
      `${LOG_TAG} 🔎 Filter "${ownerRoleFilter}" has thin results (${filteredTickets.length}) — auto-loading more`,
    );
    loadMore();
  }, [ownerRoleFilter, filteredTickets.length, loading, loadingMore, loadMore]);

  return {
    tickets: filteredTickets,
    totalCount,
    ownerRoleFilter,
    setOwnerRoleFilter,
    loading,
    loadingMore,
    error,
    hasMore,
    loadMore,
    refresh,
    silentRefresh,
    patchTicket,
    searchPending,
  };
}
