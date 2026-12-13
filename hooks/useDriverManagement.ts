/**
 * hooks/useDriverManagement.ts
 *
 * Paginated driver list for the driver management screen, backed by
 * GET /api/admin/employees/drivers/?limit=&offset= (fetchDriversPage).
 * Same shape as useAdminUsers: dedupe-on-append, capped auto-paging when a
 * filter leaves too few rows, pull-to-refresh via refresh().
 *
 * ── Filters (CLIENT-SIDE, over the pages loaded so far) ──
 * No server-side filter params are confirmed on this endpoint, so the
 * review filters narrow what's already loaded. When a filter leaves fewer
 * than MIN_VISIBLE_WHEN_FILTERED rows the hook pulls further pages, capped
 * at MAX_AUTO_PAGES per filter selection; after that, scrolling to the end
 * loads more manually. (Accurate TOTALS of what's waiting come from the
 * dashboard stats, not from counting loaded rows.)
 *
 * ── patchDriver ──
 * The review sheet changes a driver (approved, status, one fewer pending
 * document). It calls patchDriver(id, patch) so the list row updates
 * immediately — no refetch, no scroll reset. Patches are replaced by
 * server data on the next refresh().
 */

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useAuth } from '@/context/AuthContext';
import { fetchDriversPage, AppDataApiError } from '@/services/appDataApi';
import { ManagedDriver } from '@/types/driverManagement';
import { isActive, isApproved, needsReview } from '@/utils/drivers';

const LOG_TAG = '[useDriverManagement]';
const PAGE_SIZE = 20;
const MIN_VISIBLE_WHEN_FILTERED = 10;
const MAX_AUTO_PAGES = 5;

export type DriverFilter = 'all' | 'review' | 'awaiting' | 'approved' | 'inactive';

export const DRIVER_FILTERS: { key: DriverFilter; label: string }[] = [
  { key: 'all', label: 'All' },
  { key: 'review', label: 'Needs review' },
  { key: 'awaiting', label: 'Awaiting approval' },
  { key: 'approved', label: 'Approved' },
  { key: 'inactive', label: 'Inactive' },
];

function matchesFilter(d: ManagedDriver, filter: DriverFilter): boolean {
  switch (filter) {
    case 'review':   return needsReview(d);
    case 'awaiting': return !isApproved(d);
    case 'approved': return isApproved(d) && isActive(d);
    case 'inactive': return !isActive(d);
    default:         return true;
  }
}

function mergeDrivers(existing: ManagedDriver[], incoming: ManagedDriver[]): ManagedDriver[] {
  const seen = new Set(existing.map((d) => d.id));
  const deduped = incoming.filter((d) => {
    if (seen.has(d.id)) return false;
    seen.add(d.id);
    return true;
  });
  if (deduped.length !== incoming.length) {
    console.warn(`${LOG_TAG} ⚠️ Skipped ${incoming.length - deduped.length} duplicate driver(s) from an overlapping page`);
  }
  return [...existing, ...deduped];
}

export function useDriverManagement() {
  const { tokens, isAuthenticated } = useAuth();

  const [allDrivers, setAllDrivers] = useState<ManagedDriver[]>([]);
  const [totalCount, setTotalCount] = useState(0);
  const [loading, setLoading] = useState(false);
  const [loadingMore, setLoadingMore] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [hasMore, setHasMore] = useState(true);
  const [filter, setFilter] = useState<DriverFilter>('all');

  const inFlightRef = useRef(false);
  const autoPagesRef = useRef(0);

  const load = useCallback(async (offset: number, append: boolean) => {
    if (!isAuthenticated || !tokens?.accessToken) {
      console.log(`${LOG_TAG} ⏸️ Not authenticated — skipping fetch`);
      return;
    }
    if (inFlightRef.current) return;
    inFlightRef.current = true;

    append ? setLoadingMore(true) : setLoading(true);
    setError(null);

    try {
      const page = await fetchDriversPage(tokens.accessToken, { limit: PAGE_SIZE, offset });
      setAllDrivers((prev) => (append ? mergeDrivers(prev, page.results) : page.results));
      setTotalCount(page.count);
      setHasMore(page.next !== null);
    } catch (err) {
      const message = err instanceof AppDataApiError ? err.message : 'Failed to load drivers';
      console.error(`${LOG_TAG} ❌`, message);
      setError(message);
    } finally {
      append ? setLoadingMore(false) : setLoading(false);
      inFlightRef.current = false;
    }
  }, [isAuthenticated, tokens]);

  useEffect(() => {
    load(0, false);
  }, [load]);

  const loadMore = useCallback(() => {
    if (!hasMore || loadingMore || loading) return;
    load(allDrivers.length, true);
  }, [hasMore, loadingMore, loading, allDrivers.length, load]);

  const refresh = useCallback(() => {
    load(0, false);
  }, [load]);

  const patchDriver = useCallback((id: number, patch: Partial<ManagedDriver>) => {
    setAllDrivers((prev) => prev.map((d) => (d.id === id ? { ...d, ...patch } : d)));
  }, []);

  const drivers = useMemo(
    () => (filter === 'all' ? allDrivers : allDrivers.filter((d) => matchesFilter(d, filter))),
    [allDrivers, filter],
  );

  // Reset the auto-page budget on every filter change (declared before the
  // auto-load effect so it runs first).
  useEffect(() => {
    autoPagesRef.current = 0;
  }, [filter]);

  useEffect(() => {
    if (filter === 'all') return;
    if (loading || loadingMore || inFlightRef.current || !hasMore) return;
    if (drivers.length >= MIN_VISIBLE_WHEN_FILTERED) return;
    if (autoPagesRef.current >= MAX_AUTO_PAGES) return;

    autoPagesRef.current += 1;
    console.log(`${LOG_TAG} 🔎 Filter "${filter}" has thin results (${drivers.length}) — auto-loading more (${autoPagesRef.current}/${MAX_AUTO_PAGES})`);
    loadMore();
  }, [filter, drivers.length, allDrivers.length, loading, loadingMore, hasMore, loadMore]);

  return {
    drivers,
    allDrivers,
    totalCount,
    filter,
    setFilter,
    loading,
    loadingMore,
    error,
    hasMore,
    loadMore,
    refresh,
    patchDriver,
  };
}