/**
 * hooks/useFinanceDashboard.ts
 *
 * Loads GET /api/admin/finance/dashboard/ for the Finance screen.
 *
 * Why a hook and not a context: only the Finance screen reads this data,
 * and it's role-gated (FINANCE, OPERATIONS, SUPERVISOR, ADMIN, OWNER,
 * MANAGER) — so it's fetched on demand rather than at app bootstrap (see
 * the note above fetchFinanceDashboard in appDataApi.ts). If another screen
 * ever needs the same numbers, promote this to a context then.
 *
 * `forbidden` is split out from `error` so the screen can show a clear
 * "your role can't view this" message instead of a generic failure.
 */

import { useCallback, useEffect, useState } from 'react';
import { useAuth } from '@/context/AuthContext';
import { fetchFinanceDashboard, AppDataApiError } from '@/services/appDataApi';
import { FinanceDashboard } from '@/types/finance';

const LOG_TAG = '[useFinanceDashboard]';

export function useFinanceDashboard() {
  const { tokens } = useAuth();

  const [data, setData] = useState<FinanceDashboard | null>(null);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [forbidden, setForbidden] = useState(false);

  const load = useCallback(
    async (isRefresh = false) => {
      if (!tokens?.accessToken) return;
      isRefresh ? setRefreshing(true) : setLoading(true);
      setError(null);
      setForbidden(false);

      try {
        const dashboard = await fetchFinanceDashboard(tokens.accessToken);
        console.log(`${LOG_TAG} ✅ Loaded`);
        setData(dashboard);
      } catch (err) {
        if (err instanceof AppDataApiError && err.status === 403) {
          console.warn(`${LOG_TAG} 🚫 403 — this admin's role can't view finance`);
          setForbidden(true);
        } else {
          const message =
            err instanceof AppDataApiError ? err.message : 'Failed to load finance data';
          console.error(`${LOG_TAG} ❌`, message);
          setError(message);
        }
      } finally {
        isRefresh ? setRefreshing(false) : setLoading(false);
      }
    },
    [tokens?.accessToken],
  );

  useEffect(() => {
    load();
  }, [load]);

  const refresh = useCallback(() => load(true), [load]);

  return { data, loading, refreshing, error, forbidden, refresh, reload: load };
}