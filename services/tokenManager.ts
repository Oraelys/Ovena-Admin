/**
 * services/tokenManager.ts
 *
 * Owns the LIVE access/refresh token pair, outside React state.
 *
 * Why outside React state: access tokens now last 5 minutes and every
 * refresh rotates the refresh token. If the token lived in AuthContext
 * state and changed every ~4 minutes, every hook that lists `tokens` in a
 * dependency array would refetch / reset (pagination, chat threads, open
 * popups) and the admin WebSocket would reconnect on each rotation. So
 * AuthContext's `tokens` state now only changes when the SESSION changes
 * (login / logout / cold-start rehydrate), and the current pair is kept
 * here. services/authFetch.ts swaps this live token into outgoing requests.
 *
 * Guarantees:
 *  - SINGLE-FLIGHT refresh. The refresh token is single-use (rotation), so
 *    N requests that all notice an expired token must produce exactly ONE
 *    refresh call; the rest await the same promise.
 *  - New tokens are persisted (via the hook AuthContext registers) BEFORE
 *    the refresh promise resolves, so a kill right after a refresh can't
 *    leave a spent refresh token on disk.
 *  - A refresh that finishes after logout / re-login is discarded, never
 *    resurrecting an old session.
 *  - Only 401/403 from the refresh endpoint end the session. Network
 *    errors, 5xx, or an unexpected body are treated as transient: the
 *    session is kept and the next request tries again.
 *  - Anti-storm guard: no second refresh within MIN_REFRESH_INTERVAL_MS of
 *    a successful one. Protects against a device clock that's far ahead
 *    (every fresh token would look "expired" and every request would
 *    otherwise refresh).
 */

import { AuthTokens } from '../types/auth';
import { AuthApiError, refreshTokens } from './authApi';

const LOG_TAG = '[tokenManager]';

/** Refresh when the access token has less than this left. */
const EXPIRY_SKEW_MS = 30_000;
/** Never refresh again within this long of a successful refresh. */
const MIN_REFRESH_INTERVAL_MS = 10_000;

interface TokenManagerHooks {
  /** Write the new pair to durable storage. */
  persist?: (tokens: AuthTokens) => Promise<void>;
  /** The refresh token was rejected — the session is over. */
  onSessionExpired?: () => void;
}

let hooks: TokenManagerHooks = {};
let current: AuthTokens | null = null;
let lastRefreshAt = 0;
let inflight: { forTokens: AuthTokens; promise: Promise<AuthTokens | null> } | null = null;

export function configureTokenManager(next: TokenManagerHooks) {
  hooks = next;
}

/** Set the session's tokens (login / rehydrate). Pass null on logout. */
export function setSessionTokens(tokens: AuthTokens | null) {
  current = tokens;
  lastRefreshAt = 0;
  if (!tokens) inflight = null;
}

export function getSessionTokens(): AuthTokens | null {
  return current;
}

/**
 * Refresh now (or join the refresh already running). Resolves with the new
 * tokens, or null if there's no session / the refresh failed (fatal failures
 * also fire onSessionExpired).
 */
export function refreshSingleFlight(): Promise<AuthTokens | null> {
  const startedWith = current;
  if (!startedWith) return Promise.resolve(null);
  if (inflight && inflight.forTokens === startedWith) return inflight.promise;

  const promise = (async (): Promise<AuthTokens | null> => {
    try {
      console.log(`${LOG_TAG} 🔄 Refreshing access token…`);
      const next = await refreshTokens(startedWith.refreshToken);

      if (current !== startedWith) {
        console.log(`${LOG_TAG} ↩️ Session changed while refreshing — discarding the result`);
        return null;
      }

      current = next;
      lastRefreshAt = Date.now();
      try {
        await hooks.persist?.(next);
      } catch (err) {
        console.warn(`${LOG_TAG} ⚠️ Could not persist refreshed tokens (continuing in memory):`, err);
      }
      return next;
    } catch (err) {
      const status = err instanceof AuthApiError ? err.status : undefined;
      if (status === 401 || status === 403) {
        console.error(`${LOG_TAG} 🔒 Refresh token rejected (HTTP ${status}) — session is over`);
        if (current === startedWith) hooks.onSessionExpired?.();
      } else {
        console.warn(
          `${LOG_TAG} ⚠️ Refresh failed (transient — session kept, will retry on the next request):`,
          (err as Error).message,
        );
      }
      return null;
    } finally {
      if (inflight && inflight.forTokens === startedWith) inflight = null;
    }
  })();

  inflight = { forTokens: startedWith, promise };
  return promise;
}

/**
 * The access token to put on a request RIGHT NOW. Refreshes first if the
 * current one is expired or about to be. Returns null with no session.
 * If a refresh attempt fails transiently, falls back to the token we have
 * (the request may then 401 and be handled by refreshAfterUnauthorized).
 */
export async function getFreshAccessToken(): Promise<string | null> {
  const tokens = current;
  if (!tokens) return null;

  const msLeft = tokens.expiresAt - Date.now();
  const refreshedRecently = Date.now() - lastRefreshAt < MIN_REFRESH_INTERVAL_MS;
  if (msLeft > EXPIRY_SKEW_MS || refreshedRecently) return tokens.accessToken;

  const next = await refreshSingleFlight();
  return (next ?? current)?.accessToken ?? null;
}

/**
 * Called after a request using `usedAccessToken` came back 401. Returns the
 * tokens to retry with, or null if retrying can't help.
 */
export async function refreshAfterUnauthorized(usedAccessToken: string | null): Promise<AuthTokens | null> {
  const tokens = current;
  if (!tokens) return null;

  // Someone already refreshed since this request was sent → just retry with the new one.
  if (usedAccessToken && tokens.accessToken !== usedAccessToken) return tokens;

  // Refreshed moments ago and still 401 → the 401 is real (permissions etc.), not expiry.
  if (Date.now() - lastRefreshAt < MIN_REFRESH_INTERVAL_MS) return null;

  return refreshSingleFlight();
}