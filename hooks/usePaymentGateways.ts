/**
 * hooks/usePaymentGateways.ts
 *
 * Loads GET /api/admin/payments/gateways/ for the Finance screen's "Payment
 * gateways" section: which gateway takes checkouts and payouts, each
 * gateway's mode / capabilities / masked keys, and the server's warnings.
 *
 * Fetched on demand (role-gated: OWNER, ADMIN, SUPERVISOR, OPERATIONS), so a
 * 403 only affects this section. `forbidden` is split from `error` so the UI
 * can say "your role can't view this" instead of showing a failure.
 *
 * `applyConfig` lets the screen drop in the config returned by the routing
 * PATCH without a second request. The access token is read through a ref —
 * it rotates every few minutes and must not trigger a reload.
 */

import { useCallback, useEffect, useRef, useState } from 'react';

import { useAuth } from '@/context/AuthContext';
import { AppDataApiError, fetchPaymentGateways } from '@/services/appDataApi';
import { PaymentGatewayConfig } from '@/types/finance';

const LOG_TAG = '[usePaymentGateways]';

export function usePaymentGateways() {
  const { tokens } = useAuth();
  const hasToken = !!tokens?.accessToken;
  const tokenRef = useRef<string | undefined>(tokens?.accessToken);
  useEffect(() => {
    tokenRef.current = tokens?.accessToken;
  });

  const [config, setConfig] = useState<PaymentGatewayConfig | null>(null);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [forbidden, setForbidden] = useState(false);
  const requestRef = useRef(0);

  const load = useCallback(async (isRefresh = false) => {
    const token = tokenRef.current;
    if (!token) return;
    const requestId = ++requestRef.current;
    if (isRefresh) setRefreshing(true);
    else setLoading(true);
    setError(null);
    setForbidden(false);

    try {
      const data = await fetchPaymentGateways(token);
      if (requestId !== requestRef.current) return;
      setConfig(data);
    } catch (err) {
      if (requestId !== requestRef.current) return;
      if (err instanceof AppDataApiError && err.status === 403) {
        console.warn(`${LOG_TAG} 🚫 403 — this admin's role can't view payment gateways`);
        setForbidden(true);
      } else {
        const message = err instanceof Error ? err.message : 'Failed to load payment gateways';
        console.error(`${LOG_TAG} ❌`, message);
        setError(message);
      }
    } finally {
      if (requestId === requestRef.current) {
        if (isRefresh) setRefreshing(false);
        else setLoading(false);
      }
    }
  }, []);

  useEffect(() => {
    if (hasToken) load();
  }, [hasToken, load]);

  const refresh = useCallback(() => load(true), [load]);

  return { config, loading, refreshing, error, forbidden, reload: load, refresh, applyConfig: setConfig };
}

export type PaymentGatewaysState = ReturnType<typeof usePaymentGateways>;
