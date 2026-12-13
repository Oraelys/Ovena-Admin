/**
 * hooks/useAdminSettings.ts
 *
 * Loads GET /api/admin/settings/ for the Settings tab.
 *
 * Refresh behaviour:
 *  - Loads once on mount ("initial" — failures surface as `error`).
 *  - Settings is a TAB, so it stays mounted; when the tab regains focus it
 *    silently re-fetches, so a change another admin made shows up. A failed
 *    silent refresh is logged and ignored — it never replaces numbers on
 *    screen with an error.
 *  - reload('manual') is pull-to-refresh and always surfaces errors.
 *
 * The screen keeps the admin's unsaved edits separately from these server
 * values (see utils/settingsForm.ts), so none of these refreshes can
 * overwrite what they're typing.
 *
 * applyUpdated() merges the `updated` echo from a successful PATCH straight
 * into state, so the page is correct immediately even before the follow-up
 * refetch lands.
 */

import { useCallback, useEffect, useRef, useState } from 'react';
import { useFocusEffect } from 'expo-router';
import { useAuth } from '@/context/AuthContext';
import { fetchAdminSettings, AppDataApiError } from '@/services/appDataApi';
import { AdminSettings } from '@/types/adminSettings';
import { mergeUpdated } from '@/utils/settingsForm';

const LOG_TAG = '[useAdminSettings]';

type LoadMode = 'initial' | 'manual' | 'silent';

export function useAdminSettings() {
  const { tokens } = useAuth();

  const [settings, setSettings] = useState<AdminSettings | null>(null);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const inFlightRef = useRef(false);
  const hasDataRef = useRef(false);

  const load = useCallback(
    async (mode: LoadMode) => {
      if (!tokens?.accessToken || inFlightRef.current) return;
      inFlightRef.current = true;
      if (mode === 'manual') setRefreshing(true);

      try {
        const data = await fetchAdminSettings(tokens.accessToken);
        hasDataRef.current = true;
        setSettings(data);
        setError(null);
      } catch (err) {
        const message = err instanceof AppDataApiError ? err.message : 'Failed to load settings';
        if (mode === 'silent' && hasDataRef.current) {
          console.warn(`${LOG_TAG} ⚠️ Background refresh failed (ignored):`, message);
        } else {
          console.error(`${LOG_TAG} ❌`, message);
          setError(message);
        }
      } finally {
        inFlightRef.current = false;
        setLoading(false);
        if (mode === 'manual') setRefreshing(false);
      }
    },
    [tokens?.accessToken],
  );

  useEffect(() => {
    load('initial');
  }, [load]);

  // Re-fetch when the tab regains focus (skipped on the very first focus —
  // the initial load above is already running).
  useFocusEffect(
    useCallback(() => {
      if (hasDataRef.current) load('silent');
    }, [load]),
  );

  const retry = useCallback(() => {
    setLoading(true);
    setError(null);
    load('initial');
  }, [load]);

  const applyUpdated = useCallback((updated: unknown) => {
    setSettings((prev) => (prev ? mergeUpdated(prev, updated) : prev));
  }, []);

  return {
    settings,
    loading,
    refreshing,
    error,
    retry,
    refreshManual: () => load('manual'),
    refreshSilent: () => load('silent'),
    applyUpdated,
  };
}