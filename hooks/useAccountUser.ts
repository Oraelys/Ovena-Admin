/**
 * hooks/useAccountUser.ts
 *
 * Fetches the REAL user account behind a screen via
 * GET /api/admin/users/{id}/ (fetchUserDetail) so account actions know the
 * account's current is_active — the starting point of the status switch.
 *
 * Needed by screens whose own data doesn't carry that (the customer page
 * runs on mock data; the restaurant page's `admin_user` has no confirmed
 * is_active). Pass null/undefined when there's no linked user id — the
 * hook then does nothing.
 *
 * `applyActive` patches the local copy after a successful status change,
 * so the UI updates without a refetch or spinner.
 */

import { useCallback, useEffect, useState } from 'react';
import { useAuth } from '@/context/AuthContext';
import { fetchUserDetail, UserDetailApiError } from '@/services/userDetailApi';
import { UserDetailResponse } from '@/types/userDetail';

const LOG_TAG = '[useAccountUser]';

export type AccountUser = UserDetailResponse['user'];

export function useAccountUser(userId: number | string | null | undefined) {
  const { tokens } = useAuth();
  const [user, setUser] = useState<AccountUser | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const hasId = userId !== null && userId !== undefined && userId !== '';

  const load = useCallback(async () => {
    if (!hasId || !tokens?.accessToken) return;
    setLoading(true);
    setError(null);
    try {
      const res = await fetchUserDetail(String(userId), tokens.accessToken);
      setUser(res.user);
    } catch (err) {
      const message = err instanceof UserDetailApiError ? err.message : 'Failed to load the account';
      console.error(`${LOG_TAG} ❌ user ${userId}:`, message);
      setError(message);
    } finally {
      setLoading(false);
    }
  }, [hasId, userId, tokens?.accessToken]);

  useEffect(() => {
    setUser(null); // never show the previous id's account while a new one loads
    load();
  }, [load]);

  const applyActive = useCallback((isActive: boolean) => {
    setUser((prev) => (prev ? { ...prev, is_active: isActive } : prev));
  }, []);

  return { user, loading, error, reload: load, applyActive };
}