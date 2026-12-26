/**
 * hooks/useBusinessTagReview.ts
 *
 * State for reviewing ONE business's categories together:
 *
 *   load(businessId)  GET …/businesses/{id}/tag-suggestions/ — every category
 *                     with its current + suggested tags in one payload.
 *   toggle / addTags / acceptSuggestions / reset
 *                     edit a category's tag SELECTION locally (nothing is sent).
 *   saveCategory      POST …/categories/{id}/tags/ { tag_ids } — the final
 *                     decision for that category. The backend FULLY REPLACES
 *                     the category's tags with this list: ids left out are
 *                     removed, new ids added.
 *   saveMany          saves several dirty categories in order, stopping at
 *                     the first failure.
 *
 * `selected[key]` is the admin's working selection; `saved[key]` is what the
 * server has (the starting point, updated after each successful save). A
 * category is "dirty" when the two differ as sets.
 *
 * ⚠️ The payload's shape is unconfirmed; utils/tags.ts → parseBusinessReview()
 * reads it leniently. `raw` is kept so the screen can show the response as-is
 * when it isn't recognised.
 */

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';

import { useAuth } from '@/context/AuthContext';
import { fetchBusinessTagSuggestions, replaceCategoryTags } from '@/services/tagsApi';
import { ParsedBusinessReview, ReviewCategory } from '@/types/tags';
import { parseBusinessReview } from '@/utils/tags';

type Selection = Record<string, number[]>;

export function sameSet(a: number[], b: number[]): boolean {
  if (a.length !== b.length) return false;
  const set = new Set(a);
  return b.every((x) => set.has(x));
}

const idsOf = (tags: { id: number | null }[]): number[] =>
  tags.map((t) => t.id).filter((x): x is number => x !== null);

export function useBusinessTagReview() {
  const { tokens } = useAuth();
  const tokenRef = useRef<string | undefined>(tokens?.accessToken);
  useEffect(() => {
    tokenRef.current = tokens?.accessToken;
  });

  const [businessId, setBusinessId] = useState<number | null>(null);
  const [raw, setRaw] = useState<unknown>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const [selected, setSelected] = useState<Selection>({});
  const [saved, setSaved] = useState<Selection>({});
  const [savingKey, setSavingKey] = useState<string | null>(null);
  const [saveErrors, setSaveErrors] = useState<Record<string, string>>({});

  const requestRef = useRef(0);

  const parsed: ParsedBusinessReview | null = useMemo(
    () => (raw === null ? null : parseBusinessReview(raw)),
    [raw],
  );

  const load = useCallback(async (id: number) => {
    const token = tokenRef.current;
    if (!token) return;
    const requestId = ++requestRef.current;
    setBusinessId(id);
    setLoading(true);
    setError(null);
    setSaveErrors({});
    try {
      const data = await fetchBusinessTagSuggestions(id, token);
      if (requestId !== requestRef.current) return;
      const review = parseBusinessReview(data);
      const initial: Selection = {};
      review.categories.forEach((c) => {
        initial[c.key] = idsOf(c.current);
      });
      setRaw(data);
      setSelected(initial);
      setSaved(initial);
    } catch (err) {
      if (requestId !== requestRef.current) return;
      setRaw(null);
      setError(err instanceof Error ? err.message : 'Could not load tag suggestions.');
    } finally {
      if (requestId === requestRef.current) setLoading(false);
    }
  }, []);

  const toggle = useCallback((key: string, tagId: number) => {
    setSelected((prev) => {
      const cur = prev[key] ?? [];
      return { ...prev, [key]: cur.includes(tagId) ? cur.filter((x) => x !== tagId) : [...cur, tagId] };
    });
  }, []);

  const addTags = useCallback((key: string, tagIds: number[]) => {
    setSelected((prev) => {
      const cur = prev[key] ?? [];
      return { ...prev, [key]: [...cur, ...tagIds.filter((x) => !cur.includes(x))] };
    });
  }, []);

  const acceptSuggestions = useCallback((cat: ReviewCategory) => {
    addTags(cat.key, idsOf(cat.suggested));
  }, [addTags]);

  const reset = useCallback((key: string) => {
    setSelected((prev) => ({ ...prev, [key]: saved[key] ?? [] }));
    setSaveErrors((prev) => ({ ...prev, [key]: '' }));
  }, [saved]);

  /** What the server has for this category right now. */
  const savedIds = useCallback((key: string) => saved[key] ?? [], [saved]);

  const isDirty = useCallback(
    (key: string) => !sameSet(selected[key] ?? [], saved[key] ?? []),
    [selected, saved],
  );

  const saveCategory = useCallback(
    async (cat: ReviewCategory): Promise<boolean> => {
      const token = tokenRef.current;
      if (!token || cat.id === null) return false;
      const ids = selected[cat.key] ?? [];
      setSavingKey(cat.key);
      setSaveErrors((prev) => ({ ...prev, [cat.key]: '' }));
      try {
        await replaceCategoryTags(cat.id, ids, token);
        setSaved((prev) => ({ ...prev, [cat.key]: ids }));
        return true;
      } catch (err) {
        setSaveErrors((prev) => ({
          ...prev,
          [cat.key]: err instanceof Error ? err.message : 'Could not save this category.',
        }));
        return false;
      } finally {
        setSavingKey(null);
      }
    },
    [selected],
  );

  /** Saves each category in turn; returns how many were saved before a failure. */
  const saveMany = useCallback(
    async (cats: ReviewCategory[]): Promise<number> => {
      let done = 0;
      for (const cat of cats) {
        if (!(await saveCategory(cat))) break;
        done++;
      }
      return done;
    },
    [saveCategory],
  );

  return {
    businessId,
    raw,
    parsed,
    loading,
    error,
    selected,
    savingKey,
    saveErrors,
    load,
    toggle,
    addTags,
    acceptSuggestions,
    reset,
    savedIds,
    isDirty,
    saveCategory,
    saveMany,
  };
}
