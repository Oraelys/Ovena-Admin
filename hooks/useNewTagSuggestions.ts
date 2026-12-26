/**
 * hooks/useNewTagSuggestions.ts
 *
 * GET /api/admin/tags/new-tag-suggestions/?threshold&min_usage&cluster_threshold
 * — the platform-wide gap finder: category names in real use that match no
 * GlobalTag yet, clustered and ranked by usage. Loads on mount and whenever
 * one of the three tuning values changes.
 *
 * ⚠️ The response shape is unconfirmed: the raw body is logged in full by the
 * service, and utils/tags.ts → parseNewSuggestions() reads it leniently.
 */

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';

import { useAuth } from '@/context/AuthContext';
import { fetchNewTagSuggestions } from '@/services/tagsApi';
import { NewTagSuggestionParams } from '@/types/tags';
import { parseNewSuggestions } from '@/utils/tags';

export function useNewTagSuggestions(params: NewTagSuggestionParams) {
  const { tokens, isAuthenticated } = useAuth();
  const tokenRef = useRef<string | undefined>(tokens?.accessToken);
  useEffect(() => {
    tokenRef.current = tokens?.accessToken;
  });

  const [raw, setRaw] = useState<unknown>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const requestRef = useRef(0);

  const { threshold, min_usage, cluster_threshold } = params;

  const load = useCallback(async () => {
    const token = tokenRef.current;
    if (!token) return;
    const requestId = ++requestRef.current;
    setLoading(true);
    setError(null);
    try {
      const data = await fetchNewTagSuggestions({ threshold, min_usage, cluster_threshold }, token);
      if (requestId !== requestRef.current) return;
      setRaw(data);
    } catch (err) {
      if (requestId !== requestRef.current) return;
      setError(err instanceof Error ? err.message : 'Could not load tag suggestions.');
    } finally {
      if (requestId === requestRef.current) setLoading(false);
    }
  }, [threshold, min_usage, cluster_threshold]);

  useEffect(() => {
    if (isAuthenticated) load();
  }, [isAuthenticated, load]);

  const suggestions = useMemo(() => (raw === null ? [] : parseNewSuggestions(raw)), [raw]);

  return { raw, suggestions, loading, error, refresh: load };
}
