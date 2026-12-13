/**
 * hooks/useBusinesses.ts
 *
 * ONE shared copy of the business list, used by both the Businesses list
 * page and the single-business detail page.
 *
 * Why a module-level store rather than per-screen state: the two screens are
 * separate routes. If each fetched its own copy, flipping a business's
 * onboarding status on the detail page would leave the list stale until a
 * refetch. Here both read the same data, and patchBusiness() updates it
 * everywhere at once. It also lets the detail page open instantly from the
 * list without a fetch.
 *
 * Loading:
 *  - The first screen that mounts triggers the load; later screens reuse it.
 *  - loadBusinesses() follows `next` (advancing offset by the rows received)
 *    until it's null — the captured response was a single page of all 51, but
 *    this stays correct if the server starts capping page size. Safety cap:
 *    MAX_PAGES. Duplicate ids across pages are dropped.
 *  - Concurrent calls share one in-flight request.
 *  - The store is wiped when the admin signs out, so the next admin never
 *    sees the previous one's data.
 *
 * patchBusiness() changes are replaced by server data on the next refresh().
 */

import { useCallback, useEffect, useSyncExternalStore } from 'react';
import { useAuth } from '@/context/AuthContext';
import { fetchBusinessesPage, AppDataApiError } from '@/services/appDataApi';
import { ManagedBusiness } from '@/types/businessManagement';

const LOG_TAG = '[useBusinesses]';
const PAGE_SIZE = 100;
const MAX_PAGES = 20;

interface StoreState {
  businesses: ManagedBusiness[];
  loaded: boolean;
  loading: boolean;
  error: string | null;
}

const INITIAL: StoreState = { businesses: [], loaded: false, loading: false, error: null };

let state: StoreState = INITIAL;
let inflight: Promise<void> | null = null;
const listeners = new Set<() => void>();

const emit = () => listeners.forEach((l) => l());
const subscribe = (l: () => void) => {
  listeners.add(l);
  return () => {
    listeners.delete(l);
  };
};
const getSnapshot = () => state;

function setState(partial: Partial<StoreState>) {
  state = { ...state, ...partial };
  emit();
}

export async function fetchAllBusinesses(accessToken: string): Promise<ManagedBusiness[]> {
  const all: ManagedBusiness[] = [];
  const seen = new Set<number>();
  let offset = 0;

  for (let page = 0; page < MAX_PAGES; page++) {
    const res = await fetchBusinessesPage(accessToken, { limit: PAGE_SIZE, offset });
    for (const b of res.results) {
      if (!seen.has(b.id)) {
        seen.add(b.id);
        all.push(b);
      }
    }
    if (!res.next || res.results.length === 0) break;
    offset += res.results.length;
  }
  return all;
}

export function loadBusinesses(accessToken: string): Promise<void> {
  if (inflight) return inflight;

  setState({ loading: true, error: null });
  inflight = (async () => {
    try {
      const businesses = await fetchAllBusinesses(accessToken);
      setState({ businesses, loaded: true, loading: false, error: null });
      console.log(`${LOG_TAG} ✅ Loaded ${businesses.length} businesses`);
    } catch (err) {
      const message = err instanceof AppDataApiError ? err.message : 'Failed to load businesses';
      console.error(`${LOG_TAG} ❌`, message);
      setState({ loading: false, error: message });
    } finally {
      inflight = null;
    }
  })();
  return inflight;
}

export function patchBusiness(id: number, patch: Partial<ManagedBusiness>) {
  setState({ businesses: state.businesses.map((b) => (b.id === id ? { ...b, ...patch } : b)) });
}

export function resetBusinessStore() {
  inflight = null;
  state = INITIAL;
  emit();
}

export function useBusinesses() {
  const { tokens, isAuthenticated } = useAuth();
  const accessToken = tokens?.accessToken;
  const snapshot = useSyncExternalStore(subscribe, getSnapshot, getSnapshot);

  // First screen to mount loads; the rest reuse.
  useEffect(() => {
    if (isAuthenticated && accessToken && !state.loaded && !state.loading) {
      loadBusinesses(accessToken);
    }
  }, [isAuthenticated, accessToken]);

  // Never leak one admin's data to the next session.
  useEffect(() => {
    if (!isAuthenticated) resetBusinessStore();
  }, [isAuthenticated]);

  const refresh = useCallback(() => {
    if (accessToken) return loadBusinesses(accessToken);
    return Promise.resolve();
  }, [accessToken]);

  return {
    businesses: snapshot.businesses,
    loaded: snapshot.loaded,
    loading: snapshot.loading,
    error: snapshot.error,
    refresh,
    patchBusiness,
  };
}