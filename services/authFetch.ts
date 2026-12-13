/**
 * services/authFetch.ts
 *
 * Wraps the global fetch so every API helper in the app — appDataApi,
 * actionsApi, adminUsersApi, userDetailApi, adminOrdersApi, ... — keeps
 * working with 5-minute access tokens WITHOUT being edited. They all take
 * an `accessToken` argument captured from React state; this layer makes
 * that argument irrelevant:
 *
 *   1. PRE-FLIGHT  — for a request to our API carrying a Bearer header, the
 *      token is replaced with the live one from tokenManager, refreshing
 *      first if it's expired or within 30s of expiring.
 *   2. RETRY ON 401 — if the server still answers 401, refresh once
 *      (single-flight) and replay the request with the new token. If it's
 *      still 401 the response is returned untouched, so genuine
 *      permission/credential errors reach the caller exactly as before.
 *
 * What it deliberately leaves alone:
 *   - Anything not sent to API_BASE_URL (Firebase, images, ...).
 *   - Requests with no `Authorization: Bearer` header (login, refresh).
 *   - `Request` objects (the app only uses fetch(url, init)).
 *
 * Replaying requires a re-sendable body — fine for the JSON strings this
 * app sends; a one-shot stream body would not be replayable.
 *
 * Installed once, as a side effect of importing context/AuthContext (which
 * is loaded before anything can render). Idempotent.
 */

import { getFreshAccessToken, refreshAfterUnauthorized } from './tokenManager';

/** Must match the BASE_URL used by the API helpers. */
const API_BASE_URL = 'https://ovena-backend-production.up.railway.app';

const LOG_TAG = '[authFetch]';

let installed = false;

export function installAuthFetch() {
  if (installed) return;
  installed = true;

  const originalFetch = globalThis.fetch.bind(globalThis);

  globalThis.fetch = (async (input: RequestInfo | URL, init?: RequestInit): Promise<Response> => {
    const url = typeof input === 'string' ? input : input instanceof URL ? input.toString() : null;
    if (url === null || !url.startsWith(API_BASE_URL)) {
      return originalFetch(input, init);
    }

    const headers = new Headers(init?.headers);
    const authorization = headers.get('Authorization');
    if (!authorization || !authorization.startsWith('Bearer ')) {
      return originalFetch(input, init);
    }

    // 1. Pre-flight: use the live token, refreshing first if it's about to expire.
    const live = await getFreshAccessToken();
    const usedToken = live ?? authorization.slice('Bearer '.length);
    if (live) headers.set('Authorization', `Bearer ${live}`);

    const response = await originalFetch(input, { ...init, headers });
    if (response.status !== 401) return response;

    // 2. Reactive: the server says the token is no good — refresh once and replay.
    const refreshed = await refreshAfterUnauthorized(usedToken);
    if (!refreshed) return response;

    console.log(`${LOG_TAG} 🔁 401 → refreshed, retrying once: ${url.replace(API_BASE_URL, '')}`);
    headers.set('Authorization', `Bearer ${refreshed.accessToken}`);
    return originalFetch(input, { ...init, headers });
  }) as typeof fetch;

  console.log(`${LOG_TAG} ✅ Installed — API requests use the live access token and retry once on 401`);
}