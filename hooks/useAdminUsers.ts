/**
 * hooks/useAdminUsers.ts
 *
 * Paginated admin users list — mirrors useSupportTickets' shape, now with
 * a role filter (All / Customer / Driver / Business Admin / ...).
 *
 * ── Role filter ──
 * CLIENT-SIDE ONLY: it filters the pages loaded so far. No confirmed
 * server-side ?role= param exists on GET /api/admin/users/. Like
 * useSupportTickets, when a filter leaves fewer than
 * MIN_VISIBLE_WHEN_FILTERED rows it auto-loads further pages — but capped
 * at MAX_AUTO_PAGES per filter selection, so picking a rare role can't
 * silently page through the entire user base. After the cap, scrolling to
 * the end of the list still loads more manually.
 *
 * Chips = the known roles below + any other normalized role actually seen
 * in loaded data. The distinct normalized roles seen are logged
 * ("🏷️ roles seen") so you can verify they line up with the known keys —
 * if a known chip never matches anything while an unexpected one appears,
 * the normalizeRole() output differs from KNOWN_ROLES here.
 *
 * ── Search (SERVER-SIDE) ──
 * useAdminUsers(search) sends the typed text to the server (debounced) and
 * re-fetches from offset 0, so it finds users on pages that were never
 * loaded. The role filter still runs client-side on top of those results.
 * Responses from a superseded search are discarded, so a slow earlier
 * request can't overwrite a newer one. See services/searchConfig.ts.
 *
 * ── Dedupe on append ──
 * offset-based pagination against a live-changing user list can produce
 * overlapping pages — a user created or removed between page N and N+1
 * shifts everything after it by one row. mergeUsers() drops any id
 * already in state before appending, so FlatList's keyExtractor never sees
 * a duplicate ("Encountered two children with the same key").
 */

import { useState, useEffect, useCallback, useMemo, useRef } from 'react';
import { useAuth } from '@/context/AuthContext';
import { AdminAppUser } from '@/types/appData';
import { fetchAdminUsers, AdminUsersApiError } from '@/services/adminUsersApi';
import {
  normalizeSearch,
  SEARCH_DEBOUNCE_MS,
  warnIfSearchIgnored,
} from '@/services/searchConfig';
import { useDebouncedValue } from '@/hooks/useDebouncedValue';
import { normalizeRole, ROLE_LABEL } from '@/utils/roles';

const LOG_TAG = '[useAdminUsers]';
const MIN_VISIBLE_WHEN_FILTERED = 10;
const MAX_AUTO_PAGES = 5;

/** 'all' or a normalized role key. */
export type UserRoleFilter = string;

const KNOWN_ROLES = ['customer', 'driver', 'business_admin', 'business_staff', 'app_admin'];

const FALLBACK_LABEL: Record<string, string> = {
  customer: 'Customer',
  driver: 'Driver',
  business_admin: 'Business Admin',
  business_staff: 'Business Staff',
  app_admin: 'Platform Admin',
};

function roleLabel(key: string): string {
  return (ROLE_LABEL as unknown as Record<string, string>)[key] ?? FALLBACK_LABEL[key] ?? key;
}

function normalizedRolesOf(user: AdminAppUser): string[] {
  return user.roles.map((r) => normalizeRole(r) as string);
}

function mergeUsers(existing: AdminAppUser[], incoming: AdminAppUser[]): AdminAppUser[] {
  const seen = new Set(existing.map((u) => u.id));
  const deduped = incoming.filter((u) => {
    if (seen.has(u.id)) return false;
    seen.add(u.id);
    return true;
  });
  const skipped = incoming.length - deduped.length;
  if (skipped > 0) {
    console.warn(`${LOG_TAG} ⚠️ Skipped ${skipped} duplicate user(s) from an overlapping page (offset-pagination shift — list likely changed between fetches)`);
  }
  return [...existing, ...deduped];
}

export function useAdminUsers(search: string = '') {
  const { tokens, isAuthenticated } = useAuth();

  const [allUsers, setAllUsers] = useState<AdminAppUser[]>([]);
  const [totalCount, setTotalCount] = useState(0);
  const [loading, setLoading] = useState(false);
  const [loadingMore, setLoadingMore] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [hasMore, setHasMore] = useState(true);
  const [roleFilter, setRoleFilter] = useState<UserRoleFilter>('all');

  const typed = normalizeSearch(search);
  const debouncedSearch = useDebouncedValue(typed, SEARCH_DEBOUNCE_MS);
  /** True from the first keystroke until the matching results are in. */
  const searchPending = typed !== debouncedSearch;

  // The access token rotates every few minutes — read it through a ref so a
  // rotation doesn't reset the list (and the admin's scroll / search).
  const tokenRef = useRef<string | undefined>(tokens?.accessToken);
  useEffect(() => {
    tokenRef.current = tokens?.accessToken;
  }, [tokens]);

  const inFlightRef = useRef(false);
  const autoPagesRef = useRef(0);
  const requestRef = useRef(0);
  const shownSearchRef = useRef('');
  const unfilteredCountRef = useRef<number | null>(null);

  const load = useCallback(async (offset: number, append: boolean) => {
    const token = tokenRef.current;
    if (!isAuthenticated || !token) {
      console.log(`${LOG_TAG} ⏸️ Not authenticated — skipping fetch`);
      return;
    }
    if (append && inFlightRef.current) return;

    const requestId = ++requestRef.current;
    inFlightRef.current = true;

    if (append) {
      setLoadingMore(true);
    } else {
      // A new search shows its own results, not the previous query's rows.
      if (shownSearchRef.current !== debouncedSearch) {
        shownSearchRef.current = debouncedSearch;
        setAllUsers([]);
        setTotalCount(0);
        setHasMore(true);
      }
      setLoadingMore(false);
      setLoading(true);
    }
    setError(null);

    try {
      console.log(`${LOG_TAG} 🌐 Fetching offset=${offset}${debouncedSearch ? ` search="${debouncedSearch}"` : ''}`);
      const page = await fetchAdminUsers(offset, token, undefined, debouncedSearch);
      if (requestId !== requestRef.current) return; // superseded

      setAllUsers((prev) => (append ? mergeUsers(prev, page.results) : page.results));
      setTotalCount(page.count);
      setHasMore(page.next !== null);

      if (!debouncedSearch) unfilteredCountRef.current = page.count;
      else warnIfSearchIgnored(LOG_TAG, debouncedSearch, unfilteredCountRef.current, page.count);

      console.log(`${LOG_TAG} ✅ Loaded ${page.results.length} users (offset=${offset}, total=${page.count}, hasMore=${page.next !== null})`);
    } catch (err) {
      if (requestId !== requestRef.current) return;
      const message = err instanceof AdminUsersApiError ? err.message : 'Failed to load users';
      console.error(`${LOG_TAG} ❌`, message);
      setError(message);
    } finally {
      if (requestId === requestRef.current) {
        if (append) setLoadingMore(false);
        else setLoading(false);
        inFlightRef.current = false;
      }
    }
  }, [isAuthenticated, debouncedSearch]);

  // Runs on mount and again whenever the (debounced) search changes.
  useEffect(() => {
    load(0, false);
  }, [load]);

  // NOTE: offset is derived from allUsers.length, which is why a dedup-only
  // fix (rather than also changing how offset is computed) is sufficient —
  // even if this offset occasionally re-requests a row or two the client
  // already has, mergeUsers() silently drops the repeat instead of
  // duplicating it. Cursor-based pagination would be the more robust
  // long-term fix if the backend ever offers a cursor param.
  const loadMore = useCallback(() => {
    if (!hasMore || loadingMore || loading) return;
    load(allUsers.length, true);
  }, [hasMore, loadingMore, loading, allUsers.length, load]);

  const refresh = useCallback(() => {
    load(0, false);
  }, [load]);

  // ── Role filter ────────────────────────────────────────────────────────
  const filteredUsers = useMemo(
    () =>
      roleFilter === 'all'
        ? allUsers
        : allUsers.filter((u) => normalizedRolesOf(u).includes(roleFilter)),
    [allUsers, roleFilter],
  );

  const rolesSeen = useMemo(() => {
    const seen = new Set<string>();
    allUsers.forEach((u) => normalizedRolesOf(u).forEach((r) => seen.add(r)));
    return seen;
  }, [allUsers]);

  const rolesSeenKey = useMemo(() => [...rolesSeen].sort().join(','), [rolesSeen]);
  useEffect(() => {
    if (rolesSeenKey) console.log(`${LOG_TAG} 🏷️ roles seen (normalized): ${rolesSeenKey}`);
  }, [rolesSeenKey]);

  const roleTabs = useMemo(() => {
    const extras = [...rolesSeen].filter((r) => !KNOWN_ROLES.includes(r));
    return [
      { key: 'all', label: 'All' },
      ...[...KNOWN_ROLES, ...extras].map((key) => ({ key, label: roleLabel(key) })),
    ];
  }, [rolesSeen]);

  // Reset the auto-page budget whenever the filter changes (declared before
  // the auto-load effect so it runs first on a filter change).
  useEffect(() => {
    autoPagesRef.current = 0;
  }, [roleFilter]);

  // Thin filter results → pull more pages, up to MAX_AUTO_PAGES.
  useEffect(() => {
    if (roleFilter === 'all') return;
    if (loading || loadingMore || inFlightRef.current || !hasMore) return;
    if (filteredUsers.length >= MIN_VISIBLE_WHEN_FILTERED) return;
    if (autoPagesRef.current >= MAX_AUTO_PAGES) return;

    autoPagesRef.current += 1;
    console.log(`${LOG_TAG} 🔎 Filter "${roleFilter}" has thin results (${filteredUsers.length}) — auto-loading more (${autoPagesRef.current}/${MAX_AUTO_PAGES})`);
    loadMore();
  }, [roleFilter, filteredUsers.length, allUsers.length, loading, loadingMore, hasMore, loadMore]);

  return {
    users: filteredUsers,
    allUsers,
    totalCount,
    roleFilter,
    setRoleFilter,
    roleTabs,
    loading,
    loadingMore,
    error,
    hasMore,
    loadMore,
    refresh,
    searchPending,
  };
}