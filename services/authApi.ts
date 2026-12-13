/**
 * services/authApi.ts
 *
 * Thin fetch wrapper around the real Ovena Admin auth endpoints.
 *
 * Endpoints:
 *   POST /api/admin/login/        { phone_number, password } → { access, refresh }
 *   POST /api/accounts/refresh/   { refresh }                → { access, refresh }
 *   GET  /api/admin/profile/                                  → profile
 *   POST /api/admin/logout/
 *
 * ── Short-lived tokens ──
 * Access tokens now live 5 MINUTES and the refresh endpoint ROTATES the
 * refresh token (a new one comes back every time). Don't call
 * refreshTokens() directly from screens or hooks: two overlapping refreshes
 * with the same refresh token would make the second one fail and sign the
 * admin out. All refreshing goes through services/tokenManager.ts
 * (single-flight), which services/authFetch.ts triggers automatically.
 *
 * ⚠️ ASSUMPTION: the refresh request body key is `refresh` (REFRESH_BODY_KEY
 * below) and the response is { access, refresh } like login. If refresh
 * starts failing, check the "[ActionsApi]/[tokenManager]" logs — a 400 with
 * a "field required" style message means the key name differs; it's the one
 * constant to change.
 *
 * The login response itself has no user profile, so fetchCurrentUser() is
 * what populates the AdminUser shown in the app — called once right after
 * login and again on every cold start during session rehydration.
 *
 * Same raw-text-first parsing + console logging pattern as signupApi.ts, so
 * a non-JSON response body fails with a readable message instead of an
 * opaque JSON.parse crash.
 */

import {
  AdminUser,
  AuthTokens,
  LoginCredentials,
  LoginResponse,
} from "../types/auth";

const BASE_URL = "https://ovena-backend-production.up.railway.app";

const REFRESH_ENDPOINT = "/api/accounts/refresh/";
const REFRESH_BODY_KEY = "refresh";

/**
 * Refresh now happens every ~4 minutes, so dumping both tokens to Metro on
 * each one is noisy (login / cold-start still print them, as before). Flip
 * to true to see refreshed tokens again.
 */
const LOG_TOKENS_ON_REFRESH = false;

/** Used only if an access token's exp claim can't be decoded. Deliberately
 *  shorter than the 5-minute lifetime so we err on the side of refreshing. */
const FALLBACK_TOKEN_LIFETIME_MS = 4 * 60 * 1000;

class AuthApiError extends Error {
  status: number;
  constructor(message: string, status: number) {
    super(message);
    this.status = status;
    this.name = "AuthApiError";
  }
}

// ── Shared fetch helper — mirrors putJSON's raw-text-first parsing ───────────
// `quiet` skips the request/response dumps (used by refresh — those bodies
// are nothing but tokens). Error logging always stays on.
async function postJSON<T>(
  endpoint: string,
  body: object,
  token?: string,
  options: { quiet?: boolean } = {},
): Promise<T> {
  const { quiet = false } = options;
  if (!quiet) {
    console.log("🌐 POST →", endpoint);
    console.log("📤 Payload:", JSON.stringify(body, null, 2));
  }

  const res = await fetch(`${BASE_URL}${endpoint}`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
    },
    body: JSON.stringify(body),
  });

  const rawText = await res.text();
  if (!quiet)
    console.log(`📥 Raw response (${res.status}):`, rawText.slice(0, 500));

  let data: any;
  try {
    data = rawText ? JSON.parse(rawText) : {};
  } catch {
    console.error(
      `❌ Non-JSON response body [${endpoint}]:`,
      rawText.slice(0, 300),
    );
    throw new AuthApiError(
      `Server returned a non-JSON response (HTTP ${res.status}).`,
      res.status,
    );
  }

  if (!res.ok) {
    console.error(
      `❌ Backend error response [${endpoint}]:`,
      JSON.stringify(data, null, 2),
    );
    const message =
      data?.message ||
      data?.detail ||
      JSON.stringify(data) ||
      `Request failed: ${res.status}`;
    throw new AuthApiError(message, res.status);
  }

  if (!quiet) console.log("✅ Response:", JSON.stringify(data, null, 2));
  return data as T;
}

async function getJSON<T>(endpoint: string, token: string): Promise<T> {
  console.log("🌐 GET →", endpoint);

  const res = await fetch(`${BASE_URL}${endpoint}`, {
    headers: { Authorization: `Bearer ${token}` },
  });

  const rawText = await res.text();
  console.log(`📥 Raw response (${res.status}):`, rawText.slice(0, 500));

  let data: any;
  try {
    data = rawText ? JSON.parse(rawText) : {};
  } catch {
    console.error("❌ Non-JSON response body:", rawText);
    throw new AuthApiError(
      `Server returned a non-JSON response (HTTP ${res.status}).`,
      res.status,
    );
  }

  if (!res.ok) {
    console.error("❌ Backend error response:", JSON.stringify(data, null, 2));
    const message =
      data?.message ||
      data?.detail ||
      JSON.stringify(data) ||
      `Request failed: ${res.status}`;
    throw new AuthApiError(message, res.status);
  }

  console.log("✅ Response:", JSON.stringify(data, null, 2));
  return data as T;
}

// ── Wire shape — what login AND refresh return ───────────────────────────────
interface LoginWireResponse {
  access: string;
  refresh: string;
}

// JWT access tokens carry their own expiry in the payload (exp claim, in
// seconds since epoch). We decode that locally instead of trusting a
// separate "expires_in" field the backend doesn't send.
function decodeJwtExpiry(token: string): number {
  try {
    const payloadB64 = token.split(".")[1];
    const base64 = payloadB64.replace(/-/g, "+").replace(/_/g, "/");
    const padded = base64.padEnd(Math.ceil(base64.length / 4) * 4, "=");
    const binary = typeof atob === "function" ? atob(padded) : "";
    const decoded = decodeURIComponent(
      Array.from(
        binary,
        (char) => `%${char.charCodeAt(0).toString(16).padStart(2, "0")}`,
      ).join(""),
    );
    const json = JSON.parse(decoded);
    if (typeof json.exp === "number") {
      return json.exp * 1000;
    }
  } catch {
    // fall through to default below
  }
  console.warn(
    "⚠️ Could not decode the access token expiry — assuming a short lifetime so it gets refreshed early.",
  );
  return Date.now() + FALLBACK_TOKEN_LIFETIME_MS;
}

export async function login(
  credentials: LoginCredentials,
): Promise<LoginResponse> {
  const raw = await postJSON<LoginWireResponse>("/api/admin/login/", {
    phone_number: credentials.phone,
    password: credentials.password,
  });

  if (!raw.access || !raw.refresh) {
    console.error(
      "❌ Login response is missing token(s). Raw response:",
      JSON.stringify(raw, null, 2),
    );
    throw new AuthApiError("Login succeeded but no tokens were returned.", 200);
  }

  // ── Explicit token log — easy to spot/copy out of the Metro console ───────
  console.log("🔑🔑🔑 TOKENS RECEIVED FROM /api/admin/login/ 🔑🔑🔑");
  console.log("  ACCESS TOKEN: ", raw.access);
  console.log("  REFRESH TOKEN:", raw.refresh);
  console.log("🔑🔑🔑─────────────────────────────────────────🔑🔑🔑");

  const tokens: AuthTokens = {
    accessToken: raw.access,
    refreshToken: raw.refresh,
    expiresAt: decodeJwtExpiry(raw.access),
  };

  console.log(
    "  ⏱️ Decoded access token expiry:",
    new Date(tokens.expiresAt).toISOString(),
  );

  // The login response itself has no user profile. Try to fetch it, but
  // don't let a missing/unconfirmed profile endpoint block a successful
  // login — fall back to a minimal profile built from the phone number
  // that was just used to sign in.
  let user: AdminUser;
  try {
    user = await fetchCurrentUser(tokens.accessToken);
  } catch (err) {
    console.warn(
      "⚠️ Login succeeded but fetching the user profile failed — using a minimal fallback profile. " +
        "If /api/admin/profile/ is not the correct endpoint, update fetchCurrentUser() in services/authApi.ts.",
      (err as Error).message,
    );
    user = {
      id: credentials.phone,
      name: "Admin",
      email: "",
      phone: credentials.phone,
      role: "Administrator",
      twoFAEnabled: false,
    };
  }

  return { user, tokens };
}

/**
 * POST /api/accounts/refresh/ — exchanges a refresh token for a NEW access
 * token AND a NEW refresh token (rotation).
 *
 * ⚠️ Call this only via services/tokenManager.ts (single-flight). Rotation
 * means the refresh token you send is spent; a second concurrent call with
 * the same one would be rejected.
 */
export async function refreshTokens(refreshToken: string): Promise<AuthTokens> {
  const raw = await postJSON<LoginWireResponse>(
    REFRESH_ENDPOINT,
    { [REFRESH_BODY_KEY]: refreshToken },
    undefined,
    { quiet: true },
  );

  if (!raw.access) {
    // Only the KEYS are printed — the values are tokens.
    console.error(
      "❌ Refresh response is missing the access token. Response keys:",
      Object.keys(raw ?? {}),
    );
    throw new AuthApiError(
      "Token refresh succeeded but no access token was returned.",
      200,
    );
  }

  const rotated = !!raw.refresh;
  const nextRefresh = raw.refresh ?? refreshToken; // fall back if the backend ever stops rotating

  const tokens: AuthTokens = {
    accessToken: raw.access,
    refreshToken: nextRefresh,
    expiresAt: decodeJwtExpiry(raw.access),
  };

  console.log(
    `🔄 Token refresh OK — new access token expires ${new Date(tokens.expiresAt).toISOString()}` +
      (rotated ? "" : " (refresh token NOT rotated by backend)"),
  );
  if (LOG_TOKENS_ON_REFRESH) {
    console.log("  ACCESS TOKEN: ", tokens.accessToken);
    console.log("  REFRESH TOKEN:", tokens.refreshToken);
  }

  return tokens;
}

// ── Wire shape for the user profile endpoint ──────────────────────────────────
// Adjust field names here if /api/admin/profile/ returns different keys —
// this is the only place that needs to change.
interface UserProfileWireResponse {
  user?: { id: number; email: string | null; phone_number: string | null };
  profile?: { id: number; role?: string; name?: string };
  // legacy flat fallbacks
  id?: string | number;
  email?: string;
  phone_number?: string;
  name?: string;
  first_name?: string;
  last_name?: string;
  role?: string;
  avatar_url?: string;
  two_fa_enabled?: boolean;
}

function mapUserProfile(raw: UserProfileWireResponse): AdminUser {
  const u = raw.user;
  const p = raw.profile;

  const name =
    p?.name?.trim() ||
    raw.name ||
    [raw.first_name, raw.last_name].filter(Boolean).join(" ").trim() ||
    "Admin";

  const role = p?.role ?? raw.role ?? "Administrator";

  return {
    id: String(u?.id ?? raw.id ?? ""), // user id (e.g. "317")
    name,
    email: u?.email ?? raw.email ?? "",
    phone: u?.phone_number ?? raw.phone_number ?? "",
    role: role.charAt(0).toUpperCase() + role.slice(1),
    avatarUri: raw.avatar_url,
    twoFAEnabled: raw.two_fa_enabled ?? false,
  };
}

export async function fetchCurrentUser(
  accessToken: string,
): Promise<AdminUser> {
  const raw = await getJSON<UserProfileWireResponse>(
    "/api/admin/profile/",
    accessToken,
  );
  return mapUserProfile(raw);
}

export async function logout(accessToken: string): Promise<void> {
  // Best-effort — don't throw if the server-side logout fails;
  // the client clears its local session regardless.
  try {
    await postJSON("/api/admin/logout/", {}, accessToken);
  } catch {
    // Network errors on logout are non-fatal
  }
}

export { AuthApiError };

