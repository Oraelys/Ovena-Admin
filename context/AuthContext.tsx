/**
 * context/AuthContext.tsx
 *
 * Provides the authenticated admin session to every screen in the app.
 *
 * ── Short-lived tokens (5-minute access token, rotating refresh token) ──
 * The live token pair is held by services/tokenManager.ts, NOT in React
 * state, and services/authFetch.ts (installed at the top of this file)
 * makes every API request use it — refreshing before expiry and retrying
 * once on a 401. Consequences worth knowing:
 *
 *   - `tokens` here is the SESSION marker: it changes on login, logout and
 *     cold-start rehydrate, and NOT on each refresh. That's deliberate —
 *     many hooks list `tokens` in dependency arrays, and a value that
 *     changed every ~4 minutes would refetch / reset them (and reconnect
 *     the WebSocket) each time.
 *   - So `tokens.accessToken` is only a snapshot from when the session
 *     began and may be expired. Don't use it for anything but passing to
 *     the existing API helpers (which is safe — authFetch swaps in the live
 *     one). For anything that needs a genuinely valid token itself (e.g.
 *     opening a socket), call `getAccessToken()`.
 *   - If the refresh token is rejected (401/403) the session ends: state
 *     and storage are cleared, `isAuthenticated` flips to false, and the
 *     root navigator sends the admin to /login. Network errors or 5xx on
 *     refresh do NOT sign anyone out.
 *   - Coming back to the app from the background re-checks the token, since
 *     timers don't run while suspended.
 *
 * Other behaviour (unchanged):
 *  - On mount, rehydrates a previous session from AsyncStorage and shows it
 *    optimistically, then validates it against the server in the background.
 *  - `login()` calls the auth API, persists tokens + user, and updates state.
 *  - `logout()` clears everything (server + AsyncStorage + state).
 *  - `isAuthenticated` is the single source of truth for login vs. app stack.
 *
 * Every step of rehydration, login, logout, and session refresh is logged
 * to the console, mirroring services/authApi.ts and AppDataContext.tsx.
 *
 * Usage:
 *   <AuthProvider>
 *     <AppDataProvider>...</AppDataProvider>
 *   </AuthProvider>
 *
 *   const { user, isAuthenticated, login, logout, getAccessToken } = useAuth();
 */

import { clearAdminAccountsCache } from "@/services/appDataApi";
import AsyncStorage from "@react-native-async-storage/async-storage";
import React, {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useState,
} from "react";
import { AppState } from "react-native";
import {
  AuthApiError,
  fetchCurrentUser,
  login as loginRequest,
  logout as logoutRequest,
} from "../services/authApi";
import { installAuthFetch } from "../services/authFetch";
import { unregisterPushDevice } from "../services/pushDevice";
import {
  configureTokenManager,
  getFreshAccessToken,
  getSessionTokens,
  setSessionTokens,
} from "../services/tokenManager";
import { AdminUser, AuthTokens, LoginCredentials } from "../types/auth";

// Must run before anything can call fetch — this module is imported by the
// root layout, so module scope is early enough. Idempotent.
installAuthFetch();

// ─── Storage keys ─────────────────────────────────────────────────────────────
const USER_CACHE_KEY = "ovena_auth_user_v1";
const TOKENS_STORE_KEY = "ovena_auth_tokens_v1";
// Kept as a flat key too, since some legacy/API code (and the AppDataContext
// pattern this mirrors) reads "accessToken" directly.
const ACCESS_TOKEN_KEY = "accessToken";
const LOG_TAG = "[AuthContext]";

// Called by the token manager after EVERY refresh, before it resolves — the
// rotated refresh token must hit disk before anything else can use it.
async function persistTokens(tokens: AuthTokens) {
  await Promise.all([
    AsyncStorage.setItem(TOKENS_STORE_KEY, JSON.stringify(tokens)),
    AsyncStorage.setItem(ACCESS_TOKEN_KEY, tokens.accessToken),
  ]);
  console.log(`${LOG_TAG} 💾 Refreshed tokens persisted`);
}

// ─── Context shape ────────────────────────────────────────────────────────────
interface AuthContextValue {
  user: AdminUser | null;
  /** Session marker — see header. Its accessToken may be expired; pass it to
   *  the API helpers as before, or use getAccessToken() for a valid one. */
  tokens: AuthTokens | null;
  isAuthenticated: boolean;
  /** True only during the very first session rehydration on app launch */
  initializing: boolean;
  /** True while a login/logout request is in flight */
  loading: boolean;
  error: string | null;
  login: (credentials: LoginCredentials) => Promise<void>;
  logout: () => Promise<void>;
  /** Re-validates the cached session against the server */
  refreshSession: () => Promise<void>;
  /** A currently-valid access token (refreshing first if needed), or null when signed out */
  getAccessToken: () => Promise<string | null>;
}

const AuthContext = createContext<AuthContextValue>({
  user: null,
  tokens: null,
  isAuthenticated: false,
  initializing: true,
  loading: false,
  error: null,
  login: async () => {},
  logout: async () => {},
  refreshSession: async () => {},
  getAccessToken: async () => null,
});

// ─── Provider ─────────────────────────────────────────────────────────────────
export const AuthProvider: React.FC<{ children: React.ReactNode }> = ({
  children,
}) => {
  const [user, setUser] = useState<AdminUser | null>(null);
  const [tokens, setTokens] = useState<AuthTokens | null>(null);
  const [initializing, setInitializing] = useState(true);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // ── Persist helpers ──────────────────────────────────────────────────────
  const persistSession = useCallback(
    async (nextUser: AdminUser, nextTokens: AuthTokens) => {
      console.log(
        `${LOG_TAG} 💾 Persisting session for user:`,
        nextUser.name,
        `(${nextUser.phone})`,
      );
      await Promise.all([
        AsyncStorage.setItem(USER_CACHE_KEY, JSON.stringify(nextUser)),
        AsyncStorage.setItem(TOKENS_STORE_KEY, JSON.stringify(nextTokens)),
        AsyncStorage.setItem(ACCESS_TOKEN_KEY, nextTokens.accessToken),
      ]);
      console.log(`${LOG_TAG} ✅ Session persisted to AsyncStorage`);
    },
    [],
  );

  const clearSession = useCallback(async () => {
    console.log(`${LOG_TAG} 🗑️ Clearing session from state + AsyncStorage`);
    // Memory + state first so the UI reacts (redirect to /login) immediately.
    clearAdminAccountsCache();
    setSessionTokens(null);
    setUser(null);
    setTokens(null);
    await Promise.all([
      AsyncStorage.removeItem(USER_CACHE_KEY),
      AsyncStorage.removeItem(TOKENS_STORE_KEY),
      AsyncStorage.removeItem(ACCESS_TOKEN_KEY),
    ]);
    console.log(`${LOG_TAG} ✅ Session cleared`);
  }, []);

  // ── Wire the token manager (declared before the rehydrate effect so it
  // runs first) ──────────────────────────────────────────────────────────
  useEffect(() => {
    configureTokenManager({
      persist: persistTokens,
      onSessionExpired: () => {
        console.error(`${LOG_TAG} 🔒 Refresh token rejected — signing out`);
        setError("Your session expired. Please sign in again.");
        clearSession();
      },
    });
  }, [clearSession]);

  // ── Re-check the token when the app returns to the foreground ───────────
  useEffect(() => {
    const sub = AppState.addEventListener("change", (state) => {
      if (state === "active" && getSessionTokens()) {
        console.log(`${LOG_TAG} 📲 App foregrounded — checking access token`);
        getFreshAccessToken().catch(() => {});
      }
    });
    return () => sub.remove();
  }, []);

  // ── Rehydrate on launch ──────────────────────────────────────────────────
  const rehydrate = useCallback(async () => {
    console.log(`${LOG_TAG} 🔄 rehydrate() starting`);
    try {
      console.log(
        `${LOG_TAG} 📦 Reading cached user + tokens from AsyncStorage`,
      );
      const [cachedUserRaw, cachedTokensRaw] = await Promise.all([
        AsyncStorage.getItem(USER_CACHE_KEY),
        AsyncStorage.getItem(TOKENS_STORE_KEY),
      ]);

      if (!cachedUserRaw || !cachedTokensRaw) {
        console.log(
          `${LOG_TAG} ℹ️ No cached session found — staying logged out`,
        );
        setInitializing(false);
        return;
      }

      const cachedUser = JSON.parse(cachedUserRaw) as AdminUser;
      const cachedTokens = JSON.parse(cachedTokensRaw) as AuthTokens;
      console.log(
        `${LOG_TAG} ✅ Cached session found for:`,
        cachedUser.name,
        `(${cachedUser.phone})`,
      );

      // 1. Seed the token manager BEFORE the UI renders, so any request the
      //    optimistic UI fires already gets a refresh-if-expired treatment.
      setSessionTokens(cachedTokens);

      // 2. Show the stale session immediately so the admin isn't bounced to login
      setUser(cachedUser);
      setTokens(cachedTokens);
      setInitializing(false);
      console.log(
        `${LOG_TAG} 👤 Stale session applied optimistically — validating in background`,
      );

      // 3. With 5-minute tokens the cached access token is almost always
      //    expired on a cold start. getFreshAccessToken() refreshes through
      //    the same single-flight as every request made in the meantime.
      const isExpired = Date.now() >= cachedTokens.expiresAt;
      console.log(
        `${LOG_TAG} ⏱️ Access token expiry check:`,
        isExpired ? "EXPIRED — refreshing" : "still valid or about to expire",
        `(expiresAt: ${new Date(cachedTokens.expiresAt).toISOString()})`,
      );
      await getFreshAccessToken();

      const live = getSessionTokens();
      if (!live) {
        // Refresh token was rejected → onSessionExpired already cleared everything.
        console.log(
          `${LOG_TAG} 🔒 Session ended during rehydrate — nothing more to do`,
        );
        return;
      }
      if (Date.now() >= live.expiresAt) {
        // Refresh failed for a non-auth reason (offline / server hiccup).
        console.warn(
          `${LOG_TAG} ⚠️ Couldn't refresh the access token (non-auth error) — keeping the stale session; ` +
            `the next request will retry the refresh.`,
        );
        return;
      }

      // Logged on every launch so the current session's tokens are visible in Metro.
      console.log(`${LOG_TAG} 🔑🔑🔑 TOKENS ON RELOAD (rehydrate) 🔑🔑🔑`);
      console.log(`${LOG_TAG}   ACCESS TOKEN: `, live.accessToken);
      console.log(`${LOG_TAG}   REFRESH TOKEN:`, live.refreshToken);
      console.log(
        `${LOG_TAG}   Source:       `,
        isExpired
          ? "refreshed just now via /api/accounts/refresh/"
          : "cached token, still valid",
      );
      console.log(`${LOG_TAG} 🔑🔑🔑──────────────────────────────🔑🔑🔑`);

      console.log(
        `${LOG_TAG} 🌐 Fetching current user to confirm session is still valid server-side`,
      );
      const freshUser = await fetchCurrentUser(live.accessToken);
      console.log(`${LOG_TAG} ✅ Session confirmed valid for:`, freshUser.name);

      setUser(freshUser);
      await persistSession(freshUser, live);
    } catch (err) {
      const status = err instanceof AuthApiError ? err.status : undefined;
      const isAuthFailure = status === 401 || status === 403;

      if (isAuthFailure) {
        console.error(
          `${LOG_TAG} ❌ rehydrate() failed — session rejected by server (HTTP ${status}), logging out:`,
          (err as Error).message,
        );
        await clearSession();
      } else {
        console.warn(
          `${LOG_TAG} ⚠️ rehydrate() background validation failed (non-auth error) — ` +
            `keeping the optimistically-applied stale session instead of logging out:`,
          (err as Error).message,
        );
      }
    } finally {
      setInitializing(false);
      console.log(`${LOG_TAG} 🏁 rehydrate() finished`);
    }
  }, [persistSession, clearSession]);

  useEffect(() => {
    rehydrate();
  }, [rehydrate]);

  // ── Public actions ───────────────────────────────────────────────────────
  const login = useCallback(
    async (credentials: LoginCredentials) => {
      console.log(`${LOG_TAG} 🔑 login() called for phone:`, credentials.phone);
      setLoading(true);
      setError(null);
      try {
        const { user: nextUser, tokens: nextTokens } =
          await loginRequest(credentials);
        console.log(`${LOG_TAG} ✅ login() succeeded for:`, nextUser.name);
        console.log(`${LOG_TAG} 🔑 Access token: `, nextTokens.accessToken);
        console.log(`${LOG_TAG} 🔑 Refresh token:`, nextTokens.refreshToken);
        setSessionTokens(nextTokens);
        setUser(nextUser);
        setTokens(nextTokens);
        await persistSession(nextUser, nextTokens);
      } catch (err) {
        const message =
          err instanceof AuthApiError
            ? err.message
            : "Unable to sign in. Check your connection and try again.";
        console.error(`${LOG_TAG} ❌ login() failed:`, message, err);
        setError(message);
        throw err;
      } finally {
        setLoading(false);
        console.log(`${LOG_TAG} 🏁 login() finished`);
      }
    },
    [persistSession],
  );

  const logout = useCallback(async () => {
    console.log(`${LOG_TAG} 🚪 logout() called`);
    setLoading(true);
    try {
      const live = getSessionTokens();
      if (live) {
        console.log(
          `${LOG_TAG} 📵 Unregistering this device from push notifications`,
        );
        await unregisterPushDevice(live.accessToken);

        console.log(`${LOG_TAG} 🌐 Notifying server of logout`);
        await logoutRequest(live.accessToken);
      }
    } finally {
      await clearSession();
      setLoading(false);
      console.log(`${LOG_TAG} 🏁 logout() finished`);
    }
  }, [clearSession]);

  const refreshSession = useCallback(async () => {
    if (!getSessionTokens()) {
      console.log(
        `${LOG_TAG} ⏸️ refreshSession() called with no session — skipping`,
      );
      return;
    }
    console.log(`${LOG_TAG} 🔄 refreshSession() starting`);
    setLoading(true);
    setError(null);
    try {
      const accessToken = await getFreshAccessToken();
      const live = getSessionTokens();
      if (!accessToken || !live) throw new Error("Session expired");

      console.log(`${LOG_TAG} 🌐 Fetching current user`);
      const freshUser = await fetchCurrentUser(accessToken);
      console.log(
        `${LOG_TAG} ✅ refreshSession() succeeded for:`,
        freshUser.name,
      );

      setUser(freshUser);
      await persistSession(freshUser, live);
    } catch (err) {
      console.error(
        `${LOG_TAG} ❌ refreshSession() failed:`,
        (err as Error).message,
      );
      setError((err as Error).message ?? "Failed to refresh session");
    } finally {
      setLoading(false);
      console.log(`${LOG_TAG} 🏁 refreshSession() finished`);
    }
  }, [persistSession]);

  const getAccessToken = useCallback(() => getFreshAccessToken(), []);

  return (
    <AuthContext.Provider
      value={{
        user,
        tokens,
        isAuthenticated: !!user && !!tokens,
        initializing,
        loading,
        error,
        login,
        logout,
        refreshSession,
        getAccessToken,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
};

export const useAuth = () => useContext(AuthContext);
