/**
 * services/searchConfig.ts
 *
 * ONE place that decides how the app asks the server to search a list.
 *
 * Searching used to filter only the pages already loaded (20 rows at a time),
 * so a user / driver / ticket further down simply "wasn't there". Now the
 * typed text is sent to the list endpoint and the SERVER decides what matches;
 * the list is re-fetched from offset 0 for each (debounced) query.
 *
 * ⚠️ UNVERIFIED: `search` is Django REST Framework's default SearchFilter
 * parameter, but none of these endpoints' Swagger entries were seen with it.
 * If the backend names it something else (`q`, `query`, `keyword` …) change
 * SEARCH_PARAM below — nothing else needs touching. And if a backend ignores
 * it, the list just comes back unfiltered: warnIfSearchIgnored() prints a
 * console warning when that looks like what happened.
 */

export const SEARCH_PARAM = 'search';

/** Wait this long after the last keystroke before asking the server. */
export const SEARCH_DEBOUNCE_MS = 400;

export function normalizeSearch(query?: string | null): string {
  return (query ?? '').trim();
}

/** Appends `&search=…` (or `?search=…`) to an endpoint when there's a query. */
export function appendSearch(endpoint: string, query?: string | null): string {
  const q = normalizeSearch(query);
  if (!q) return endpoint;
  const joiner = endpoint.includes('?') ? '&' : '?';
  return `${endpoint}${joiner}${SEARCH_PARAM}=${encodeURIComponent(q)}`;
}

/**
 * Cheap diagnostic: a search that returns exactly as many rows as the
 * unfiltered list almost certainly wasn't applied by the server.
 * (Short queries are skipped — "a" can legitimately match everything.)
 */
export function warnIfSearchIgnored(
  logTag: string,
  query: string,
  unfilteredCount: number | null,
  resultCount: number,
): void {
  const q = normalizeSearch(query);
  if (q.length < 3 || unfilteredCount === null || unfilteredCount < 10) return;
  if (resultCount === unfilteredCount) {
    console.warn(
      `${logTag} ⚠️ Searching "${q}" returned the SAME total (${resultCount}) as the unfiltered list — ` +
        `the backend may be ignoring ?${SEARCH_PARAM}=. If so, set SEARCH_PARAM in services/searchConfig.ts.`,
    );
  }
}
