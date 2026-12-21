/**
 * hooks/useEnforcementAction.ts
 *
 * The busy / error bookkeeping every enforcement write shares (issue a
 * penalty, lift a suspension, review an appeal …), so each popup and sheet
 * doesn't repeat the same try / catch:
 *
 *   const { busy, error, run, clearError } = useEnforcementAction();
 *   const result = await run((token) => voidPenalty(id, token), 'Could not void the penalty.');
 *   if (result) { …success… }          // null = it failed; `error` is set
 *
 * Errors are shown via `error` (inline in the popup), never thrown. The
 * message is whatever the backend said — including DRF field errors, which
 * services/actionsApi.ts flattens — falling back to `fallback`.
 */

import { useCallback, useRef, useState } from 'react';
import { useAuth } from '@/context/AuthContext';

export function useEnforcementAction() {
  const { tokens } = useAuth();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const tokenRef = useRef<string | undefined>(tokens?.accessToken);
  tokenRef.current = tokens?.accessToken;
  const busyRef = useRef(false);

  const run = useCallback(
    async <T,>(fn: (accessToken: string) => Promise<T>, fallback: string): Promise<T | null> => {
      const token = tokenRef.current;
      if (!token) {
        setError('You are signed out. Please sign in again.');
        return null;
      }
      if (busyRef.current) return null; // ignore double taps
      busyRef.current = true;
      setBusy(true);
      setError(null);
      try {
        return await fn(token);
      } catch (err) {
        setError(err instanceof Error && err.message ? err.message : fallback);
        return null;
      } finally {
        busyRef.current = false;
        setBusy(false);
      }
    },
    [],
  );

  const clearError = useCallback(() => setError(null), []);

  return { busy, error, run, clearError };
}
