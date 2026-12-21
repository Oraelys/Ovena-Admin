/**
 * hooks/useDashboardStats.ts
 *
 * Loads the enhanced GET /api/admin/dashboard/stats/ for the Home screen.
 *
 * Refresh behaviour:
 *  - Fetches when the screen gains focus, then re-polls every
 *    POLL_INTERVAL_MS while it STAYS focused. The tab navigator keeps Home
 *    mounted when you switch tabs, so polling is tied to focus rather than
 *    mount — no background requests while you're on another tab.
 *  - Polls are "auto": once data exists, a failed poll is logged and
 *    ignored (it shouldn't replace numbers on screen with an error). Only
 *    a failure with NO data yet sets `error`.
 *  - refresh() is the manual / pull-to-refresh path: shows the spinner and
 *    always surfaces errors.
 */

import { useAuth } from "@/context/AuthContext";
import { AppDataApiError, fetchDashboardStats } from "@/services/appDataApi";
import { AdminDashboardStats } from "@/types/dashboardStats";
import { useFocusEffect } from "expo-router";
import { useCallback, useRef, useState } from "react";

const LOG_TAG = "[useDashboardStats]";
const POLL_INTERVAL_MS = 30_000;

type FetchMode = "auto" | "manual";

export function useDashboardStats() {
  const { tokens } = useAuth();

  const [stats, setStats] = useState<AdminDashboardStats | null>(null);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const inFlightRef = useRef(false);
  const hasDataRef = useRef(false);

  const fetchStats = useCallback(
    async (mode: FetchMode) => {
      if (!tokens?.accessToken || inFlightRef.current) return;
      inFlightRef.current = true;
      if (mode === "manual") setRefreshing(true);

      try {
        const data = await fetchDashboardStats(tokens.accessToken);
        hasDataRef.current = true;
        setStats(data);
        setError(null);
      } catch (err) {
        const message =
          err instanceof AppDataApiError || err instanceof Error
            ? err.message
            : "Failed to load dashboard stats";
        if (mode === "auto" && hasDataRef.current) {
          console.warn(
            `${LOG_TAG} ⚠️ Background poll failed (ignored):`,
            message,
          );
        } else {
          console.error(`${LOG_TAG} ❌`, message);
          setError(message);
        }
      } finally {
        inFlightRef.current = false;
        setLoading(false);
        if (mode === "manual") setRefreshing(false);
      }
    },
    [tokens?.accessToken],
  );

  useFocusEffect(
    useCallback(() => {
      fetchStats("auto");
      const id = setInterval(() => fetchStats("auto"), POLL_INTERVAL_MS);
      return () => clearInterval(id);
    }, [fetchStats]),
  );

  const refresh = useCallback(() => fetchStats("manual"), [fetchStats]);

  return { stats, loading, refreshing, error, refresh };
}
