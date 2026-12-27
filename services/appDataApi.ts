/**
 * services/appDataApi.ts
 *
 * Fetches the aggregated dashboard payload as 10 parallel requests
 * (no single "bootstrap" endpoint exists on the backend, so we compose
 * one client-side). Each request uses the same raw-text-first parsing +
 * console logging convention as authApi.ts, tagged with its own endpoint
 * so a failure in any one of the 10 is immediately identifiable in the
 * Metro log.
 *
 * PASSIVE ONLY: every request here is parameterless and fires on load —
 * no pagination inputs, no POST bodies. Anything requiring caller-supplied
 * inputs (paginated ticket lists, ticket messages, sending messages) lives
 * in services/supportActionsApi.ts instead, under its own
 * SupportActionsApiError so the two failure sources are never conflated.
 *
 * NOTE: Most console logs below are commented out now that most endpoints
 * have been confirmed to return correct data. Each commented log has a
 * note beside it describing what it prints — uncomment as needed to
 * re-verify a specific endpoint without guessing at shapes.
 *
 * ⚠️ /api/admin/withdrawals/ and /api/admin/referrals/payouts/ have NOT
 * been confirmed against real responses yet — both samples provided were
 * Swagger/OpenAPI example stubs. Their logs are left ACTIVE (not commented)
 * below until verified live.
 */

import AsyncStorage from "@react-native-async-storage/async-storage";
import { AdminSettings } from "../types/adminSettings";
import {
  AdminAppUser,
  AllAppData,
  Business,
  Coupon,
  DashboardStats,
  Driver,
  Feature,
  PaginatedResponse,
  Plan,
  ReferralPayout,
  SupportTicket,
  Withdrawal,
} from "../types/appData";
import { ManagedBusiness } from "../types/businessManagement";
import { AdminDashboardStats } from "../types/dashboardStats";
import { appendSearch } from "./searchConfig";
import {
  Appeal,
  AppealFilters,
  BanCluster,
  Penalty,
  PenaltyFilters,
  Suspension,
  SuspensionFilters,
} from "../types/enforcement";
import { DriverDocument, ManagedDriver } from "../types/driverManagement";
import { FinanceDashboard,
  PaymentGatewayConfig,
} from "../types/finance";
import { normalizeRole } from "../utils/roles";

const BASE_URL = "https://ovena-backend-production.up.railway.app";
const LOG_TAG = "[appDataApi]";

class AppDataApiError extends Error {
  status: number;
  endpoint: string;
  constructor(message: string, status: number, endpoint: string) {
    super(message);
    this.status = status;
    this.endpoint = endpoint;
    this.name = "AppDataApiError";
  }
}

async function getJSON<T>(endpoint: string, accessToken: string): Promise<T> {
  // console.log(`${LOG_TAG} 🌐 GET →`, endpoint);
  // Prints: the request URL path only, e.g. "/api/admin/dashboard/stats/"

  const res = await fetch(`${BASE_URL}${endpoint}`, {
    headers: { Authorization: `Bearer ${accessToken}` },
  });

  const rawText = await res.text();
  // console.log(`${LOG_TAG} 📥 Raw response (${res.status}) [${endpoint}]:`, rawText.slice(0, 500));
  // Prints: HTTP status code + first 500 chars of the raw response body
  // (unparsed string) — useful to check for HTML error pages / truncated JSON.

  let data: any;
  try {
    data = rawText ? JSON.parse(rawText) : {};
  } catch {
    console.error(
      `${LOG_TAG} ❌ Non-JSON response body [${endpoint}]:`,
      rawText.slice(0, 300),
    );
    // Kept active (not commented): only fires on a genuine parse failure,
    // e.g. Django returning an HTML 404/500 page instead of JSON.
    throw new AppDataApiError(
      `Server returned a non-JSON response (HTTP ${res.status}) for ${endpoint}.`,
      res.status,
      endpoint,
    );
  }

  if (!res.ok) {
    console.error(
      `${LOG_TAG} ❌ Backend error response [${endpoint}]:`,
      JSON.stringify(data, null, 2),
    );
    // Kept active: only fires on a non-2xx status with a valid JSON error
    // body, e.g. { "detail": "..." } — useful to see the exact backend
    // error message/shape when a request is rejected.
    const message =
      data?.message ??
      data?.detail ??
      `Request failed (${res.status}) for ${endpoint}`;
    throw new AppDataApiError(message, res.status, endpoint);
  }

  // console.log(`${LOG_TAG} ✅ Response [${endpoint}]:`, JSON.stringify(data, null, 2));
  // Prints: the full parsed JSON body for this single endpoint. Shape
  // depends on `endpoint` — one of DashboardStats, Coupon[], or
  // PaginatedResponse<Business|AdminAppUser|SupportTicket|Withdrawal|Driver|Feature|Plan|ReferralPayout>.
  return data as T;
}

export async function fetchAllAppData(
  accessToken: string,
): Promise<AllAppData> {
  const [
    stats,
    coupons,
    businesses,
    users,
    supportTickets,
    withdrawals,
    drivers,
    features,
    plans,
    referralPayouts,
  ] = await Promise.all([
    getJSON<DashboardStats>("/api/admin/dashboard/stats/", accessToken),
    // ?reward=all — without this the backend defaults to one coupon type only
    // (reward coupons used in spin wheels vs. marketing coupons used in
    // promo campaigns are the same model, filtered by is_reward on the
    // backend). This screen needs to see both, so request all explicitly.
    getJSON<Coupon[]>("/api/admin/coupons/all/?reward=all", accessToken),
    getJSON<PaginatedResponse<Business>>(
      "/api/admin/employees/businesses/",
      accessToken,
    ),
    getJSON<PaginatedResponse<AdminAppUser>>("/api/admin/users/", accessToken),
    getJSON<PaginatedResponse<SupportTicket>>(
      "/api/admin/support/tickets/",
      accessToken,
    ),
    getJSON<PaginatedResponse<Withdrawal>>(
      "/api/admin/withdrawals/",
      accessToken,
    ),
    getJSON<PaginatedResponse<Driver>>(
      "/api/admin/employees/drivers/",
      accessToken,
    ),
    getJSON<PaginatedResponse<Feature>>("/api/admin/features/", accessToken),
    getJSON<PaginatedResponse<Plan>>("/api/admin/plan/", accessToken),
    getJSON<PaginatedResponse<ReferralPayout>>(
      "/api/admin/referrals/payouts/",
      accessToken,
    ),
  ]);

  // ... rest unchanged

  // console.log(`${LOG_TAG} ✅ All 10 endpoints resolved`);
  // Prints: nothing but a marker string — confirms Promise.all settled successfully.

  // console.log(`${LOG_TAG} 📊 stats:`, stats);
  // Prints: { users: {total, active, inactive}, employees: {drivers, businesses},
  //   withdrawals: {...}, drivers: {...}, referrals: {eligible_users_for_payout} }

  // console.log(`${LOG_TAG} 🎟️ coupons (${coupons.length}):`, coupons);
  // Prints: array count + full Coupon[] array.

  // console.log(`${LOG_TAG} 🏢 businesses (${businesses.count} total, ${businesses.results.length} on this page):`, businesses);
  // Prints: paginated Business[] — id, business_name, business_type, country,
  // business_address, email, phone_number, onboarding_complete, created_at,
  // branches_count, admin_user (nullable).

  // console.log(`${LOG_TAG} 👥 users (${users.count} total, ${users.results.length} on this page):`, users);
  // Prints: paginated AdminAppUser[] — id, email (nullable), phone_number
  // (nullable), is_active, is_staff, roles (string[]).

  // console.log(`${LOG_TAG} 🎫 supportTickets (${supportTickets.count} total, ${supportTickets.results.length} on this page):`, supportTickets);
  // // Prints: paginated SupportTicket[] — id (ULID), category, subject, status,
  // // priority, is_blocking, created_at, closed_at (nullable), owner_role,
  // // owner_id, owner_email.

  // console.log(`${LOG_TAG} 💸 withdrawals (${withdrawals.count} total, ${withdrawals.results.length} on this page) — ⚠️ UNVERIFIED SHAPE, log kept active:`, withdrawals);
  // Kept ACTIVE deliberately: this endpoint's type was inferred from a
  // Swagger example stub, not a confirmed real response. Comment this out
  // once you've confirmed the real shape matches.

  // console.log(`${LOG_TAG} 🛵 drivers (${drivers.count} total, ${drivers.results.length} on this page):`, drivers);
  // Prints: paginated Driver[] — id, user ({id, email, phone_number,
  // is_active, is_approved}), first_name, last_name, gender, is_online,
  // is_available, last_location_update, vehicle_make/type/number
  // (type+number nullable), total_deliveries, avg_rating, created_at,
  // latest_onboarding_status, latest_onboarding_submitted_at,
  // pending_documents_count, pending_onboarding_submissions_count.

  // console.log(`${LOG_TAG} 🚩 features (${features.count} total, ${features.results.length} on this page):`, features);
  // Prints: paginated Feature[] — id, code, description, created_at, updated_at.

  // console.log(`${LOG_TAG} 💳 plans (${plans.count} total, ${plans.results.length} on this page):`, plans);
  // Prints: paginated Plan[] — id, name, amount (likely kobo), interval
  // ("monthly"), audience ("business"), description.

  // console.log(`${LOG_TAG} 🎁 referralPayouts (${referralPayouts.count} total, ${referralPayouts.results.length} on this page) — ⚠️ UNVERIFIED SHAPE, log kept active:`, referralPayouts);
  // Kept ACTIVE deliberately: this endpoint's type was inferred from a
  // Swagger example stub (example.org URLs, "string" id, int32-max
  // placeholders, a suspicious negative amount). Comment this out once
  // you've confirmed the real shape matches.

  return {
    stats,
    coupons,
    businesses,
    users,
    supportTickets,
    withdrawals,
    drivers,
    features,
    plans,
    referralPayouts,
  };
}

// ── GET /api/admin/dashboard/stats/ (ENHANCED) ──────────────────────────────
//
// Same endpoint the bootstrap already calls, but typed with the enhanced
// shape (adds `realtime` + `today`) and fetched on its own so the home
// screen can re-poll it for live rider / revenue numbers without
// re-running all 10 bootstrap requests.
//
// ⚠️ UNVERIFIED SHAPE — log kept ACTIVE. It also warns when the two new
// sections are missing, which would mean production is still on the old
// backend.
export async function fetchDashboardStats(
  accessToken: string,
): Promise<AdminDashboardStats> {
  const endpoint = "/api/admin/dashboard/stats/";
  console.log(`${LOG_TAG} 🌐 GET →`, endpoint);
  const data = await getJSON<AdminDashboardStats>(endpoint, accessToken);
  // console.log(
  //   `${LOG_TAG} 📊 dashboard stats (enhanced) — ⚠️ UNVERIFIED SHAPE, log kept active:`,
  //   JSON.stringify(data, null, 2),
  // );
  if (!data.realtime || !data.today) {
    console.warn(
      `${LOG_TAG} ⚠️ dashboard stats missing new section(s) — realtime: ${!!data.realtime}, today: ${!!data.today}. Backend may not have the enhanced version deployed.`,
    );
  }
  return data;
}

// ── GET /api/admin/finance/dashboard/ ───────────────────────────────────────
//
// Deliberately NOT added to the Promise.all in fetchAllAppData(): this
// endpoint is role-gated (FINANCE, OPERATIONS, SUPERVISOR, ADMIN, OWNER,
// MANAGER). If it were the 11th bootstrap request, an admin with another
// role (e.g. SUPPORT) would get a 403 and Promise.all would reject the
// ENTIRE app bootstrap. It's fetched on demand by hooks/useFinanceDashboard
// instead, so a 403 only affects the finance screen.
//
// ⚠️ UNVERIFIED SHAPE — typed from the Swagger report, not a live response.
// Log kept ACTIVE; comment it out once the real shape is confirmed.
export async function fetchFinanceDashboard(
  accessToken: string,
): Promise<FinanceDashboard> {
  const endpoint = "/api/admin/finance/dashboard/";
  console.log(`${LOG_TAG} 🌐 GET →`, endpoint);
  const data = await getJSON<FinanceDashboard>(endpoint, accessToken);
  console.log(
    `${LOG_TAG} 💰 finance dashboard — ⚠️ UNVERIFIED SHAPE, log kept active:`,
    JSON.stringify(data, null, 2),
  );
  return data;
}

// ── GET /api/admin/payments/gateways/ ────────────────────────────────────────
//
// Which payment gateway (Paystack / Korapay) takes checkouts and sends
// payouts, plus each gateway's mode, capabilities and masked keys.
// Roles: OWNER, ADMIN, SUPERVISOR, OPERATIONS — anyone else gets a 403
// (hooks/usePaymentGateways turns that into a "no access" state). Fetched on
// demand, not in the bootstrap. The matching PATCH is in actionsApi.ts.
//
// Key previews are already masked by the server, but the log still prints
// only modes and routing, never the previews.
export async function fetchPaymentGateways(
  accessToken: string,
): Promise<PaymentGatewayConfig> {
  const endpoint = "/api/admin/payments/gateways/";
  console.log(`${LOG_TAG} 🌐 GET →`, endpoint);
  const data = await getJSON<PaymentGatewayConfig>(endpoint, accessToken);
  console.log(
    `${LOG_TAG} 🏦 payment gateways — routing:`,
    JSON.stringify(data?.active_routing),
    "| modes:",
    JSON.stringify(
      Object.fromEntries(
        Object.entries(data?.gateways ?? {}).map(([k, g]) => [
          k,
          `${g.mode}${g.configured ? "" : " (not configured)"}`,
        ]),
      ),
    ),
    "| warnings:",
    JSON.stringify(data?.warnings ?? []),
  );
  return data;
}

// ── GET /api/admin/withdrawals/ and /{withdrawal_id}/ ────────────────────────
//
// The bootstrap already loads page 1 of the list; the Withdrawals screen
// (app/ops/finance/withdrawals.tsx) pages through it itself. Rows now carry
// `provider`, `provider_transfer_code` and `provider_transfer_ref` next to the
// older paystack_* fields. No filter / search params are documented, so none
// are sent — the screen filters the loaded rows.
export async function fetchWithdrawalsPage(
  accessToken: string,
  { limit = 20, offset = 0 }: { limit?: number; offset?: number; search?: string } = {},
): Promise<PaginatedResponse<Withdrawal>> {
  const endpoint = `/api/admin/withdrawals/?limit=${limit}&offset=${offset}`;
  console.log(`${LOG_TAG} 🌐 GET →`, endpoint);
  const page = await getJSON<PaginatedResponse<Withdrawal>>(endpoint, accessToken);
  if (offset === 0) {
    const first = page.results[0];
    console.log(
      `${LOG_TAG} 💸 withdrawals (${page.count} total) — first row provider fields:`,
      JSON.stringify(
        first
          ? {
              provider: first.provider,
              provider_transfer_code: first.provider_transfer_code,
              provider_transfer_ref: first.provider_transfer_ref,
              paystack_transfer_ref: first.paystack_transfer_ref,
            }
          : null,
      ),
    );
  }
  return page;
}

export async function fetchWithdrawal(
  withdrawalId: string,
  accessToken: string,
): Promise<Withdrawal> {
  const endpoint = `/api/admin/withdrawals/${withdrawalId}/`;
  console.log(`${LOG_TAG} 🌐 GET →`, endpoint);
  return getJSON<Withdrawal>(endpoint, accessToken);
}

// ── GET /api/admin/settings/ ─────────────────────────────────────────────────
//
// Platform settings (fees, order rules, maintenance mode). Open to any admin;
// the matching PATCH (updateAdminSettings, actionsApi.ts) is role-gated.
// Fetched on demand by hooks/useAdminSettings, not in the bootstrap.
//
// ⚠️ UNVERIFIED SHAPE — typed from the Swagger report; log kept ACTIVE.
export async function fetchAdminSettings(
  accessToken: string,
): Promise<AdminSettings> {
  const endpoint = "/api/admin/settings/";
  console.log(`${LOG_TAG} 🌐 GET →`, endpoint);
  const data = await getJSON<AdminSettings>(endpoint, accessToken);
  console.log(
    `${LOG_TAG} ⚙️ settings — ⚠️ UNVERIFIED SHAPE, log kept active:`,
    JSON.stringify(data, null, 2),
  );
  return data;
}

// ── GET /api/admin/employees/businesses/?limit=&offset= ─────────────────────
//
// One page of businesses. The captured real response had count 51 with all
// 51 rows and next: null, so one call may return everything — but
// hooks/useBusinesses keeps following `next` (advancing offset) until it's
// null, so it also works if the server ever caps the page size. If the
// endpoint ignores limit/offset it simply returns what it returns.
// (The bootstrap above fetches this same endpoint with no params.)
export async function fetchBusinessesPage(
  accessToken: string,
  { limit = 100, offset = 0 }: { limit?: number; offset?: number } = {},
): Promise<PaginatedResponse<ManagedBusiness>> {
  const endpoint = `/api/admin/employees/businesses/?limit=${limit}&offset=${offset}`;
  const data = await getJSON<PaginatedResponse<ManagedBusiness>>(
    endpoint,
    accessToken,
  );
  console.log(
    `${LOG_TAG} 🏢 businesses page (${data.count} total, ${data.results.length} on this page, offset=${offset}, next=${data.next ? "yes" : "no"})`,
  );
  return data;
}

// ── GET /api/admin/employees/drivers/?limit=&offset= ────────────────────────
//
// Paginated READ for the driver management screen. (The bootstrap above
// only fetches the first, default-sized page of this same endpoint.) Like
// fetchDashboardStats, it lives here because it's a read; the driver
// WRITES (approve / status / document review) are in actionsApi.ts.
export async function fetchDriversPage(
  accessToken: string,
  { limit = 20, offset = 0, search }: { limit?: number; offset?: number; search?: string } = {},
): Promise<PaginatedResponse<ManagedDriver>> {
  const endpoint = appendSearch(
    `/api/admin/employees/drivers/?limit=${limit}&offset=${offset}`,
    search,
  );
  const data = await getJSON<PaginatedResponse<ManagedDriver>>(
    endpoint,
    accessToken,
  );
  console.log(
    `${LOG_TAG} 🛵 drivers page (${data.count} total, ${data.results.length} on this page, offset=${offset})`,
  );
  return data;
}

// ── GET /api/admin/employees/drivers/{driver_id}/documents/ ─────────────────
//
// ⚠️ ENDPOINT NOT CONFIRMED. The Swagger report documents how to REVIEW a
// document (…/drivers/{id}/documents/{doc_id}/review/) but not how to LIST
// a driver's documents. This path is the REST-convention guess implied by
// the review route. If it 404s the review sheet says so and offers a
// "review by document ID" fallback; once you know the real endpoint (or
// which response already carries the documents), change DRIVER_DOCUMENTS_PATH.
//
// Accepts either a bare array or a paginated { results } wrapper. The raw
// response is logged (active) so the real shape — especially the field that
// holds the file URL — can be read straight off Metro.
const DRIVER_DOCUMENTS_PATH = (driverId: number | string) =>
  `/api/admin/employees/drivers/${driverId}/documents/`;

export async function fetchDriverDocuments(
  driverId: number | string,
  accessToken: string,
): Promise<DriverDocument[]> {
  const endpoint = DRIVER_DOCUMENTS_PATH(driverId);
  console.log(`${LOG_TAG} 🌐 GET →`, endpoint);
  const data = await getJSON<
    DriverDocument[] | PaginatedResponse<DriverDocument>
  >(endpoint, accessToken);
  console.log(
    `${LOG_TAG} 📄 driver ${driverId} documents — ⚠️ UNVERIFIED SHAPE, log kept active:`,
    JSON.stringify(data, null, 2),
  );
  return Array.isArray(data) ? data : (data?.results ?? []);
}

// ── Admin accounts (for ticket assignment) ──────────────────────────────────
//
// Speed-ups vs. the first version:
//   1. Parallel pages — page 1 reveals `count`, the rest are fetched together
//      (was: one request after another, ~13 in a row if the server caps limit).
//   2. Cache — in memory (10 min) + AsyncStorage, so a cold start shows the
//      last known list instantly and refreshes behind it.
//   3. In-flight dedupe — prefetch + sheet open share a single request.
// ⚠️ UNVERIFIED FILTER — check the 👮 log. Best long-term fix is backend-side
// (a dedicated admins endpoint, or ?is_staff=true) → one small request.

const ADMINS_CACHE_KEY = "ovena_admin_accounts_v1";
const ADMINS_TTL_MS = 10 * 60 * 1000;

let adminsCache: { at: number; data: AdminAppUser[] } | null = null;
let adminsInflight: Promise<AdminAppUser[]> | null = null;

const isAdminUser = (u: AdminAppUser) =>
  u.is_active &&
  (u.is_staff || u.roles.some((r) => normalizeRole(r) === "app_admin"));

async function fetchAdminAccountsFresh(
  accessToken: string,
): Promise<AdminAppUser[]> {
  const LIMIT = 100;
  const url = (offset: number) =>
    `/api/admin/users/?limit=${LIMIT}&offset=${offset}`;

  const first = await getJSON<PaginatedResponse<AdminAppUser>>(
    url(0),
    accessToken,
  );
  const rows = [...first.results];
  const step = first.results.length;

  if (first.next && step > 0) {
    const offsets: number[] = [];
    for (let o = step; o < first.count && offsets.length < 40; o += step) {
      offsets.push(o);
    }
    const pages = await Promise.all(
      offsets.map((o) =>
        getJSON<PaginatedResponse<AdminAppUser>>(url(o), accessToken),
      ),
    );
    pages.forEach((p) => rows.push(...p.results));
  }

  const byId = new Map<number, AdminAppUser>();
  rows.forEach((u) => byId.set(u.id, u));
  const admins = [...byId.values()].filter(isAdminUser);
  console.log(
    `${LOG_TAG} 👮 ${admins.length} admin(s) of ${byId.size} users:`,
    admins.map((a) => a.id),
  );
  return admins;
}

/** Synchronous — whatever is in memory right now (possibly stale). */
export function getCachedAdminAccounts(): AdminAppUser[] | null {
  return adminsCache?.data ?? null;
}

/** Seeds the memory cache from disk (marked stale so a refetch still happens). */
export async function hydrateAdminAccountsFromDisk(): Promise<
  AdminAppUser[] | null
> {
  if (adminsCache) return adminsCache.data;
  try {
    const raw = await AsyncStorage.getItem(ADMINS_CACHE_KEY);
    if (!raw) return null;
    const data = JSON.parse(raw);
    if (!Array.isArray(data)) return null;
    if (!adminsCache) adminsCache = { at: 0, data };
    return data;
  } catch {
    return null;
  }
}

/** Cached (<10 min) → instant. Otherwise one shared network fetch. */
export function loadAdminAccounts(
  accessToken: string,
  { force = false }: { force?: boolean } = {},
): Promise<AdminAppUser[]> {
  const fresh = adminsCache && Date.now() - adminsCache.at < ADMINS_TTL_MS;
  if (!force && fresh) return Promise.resolve(adminsCache!.data);
  if (adminsInflight) return adminsInflight;

  adminsInflight = (async () => {
    try {
      const data = await fetchAdminAccountsFresh(accessToken);
      adminsCache = { at: Date.now(), data };
      AsyncStorage.setItem(ADMINS_CACHE_KEY, JSON.stringify(data)).catch(
        () => {},
      );
      return data;
    } finally {
      adminsInflight = null;
    }
  })();
  return adminsInflight;
}

export function clearAdminAccountsCache() {
  adminsCache = null;
  adminsInflight = null;
  AsyncStorage.removeItem(ADMINS_CACHE_KEY).catch(() => {});
}

// ════════════════════════════════════════════════════════════════════════════
// ENFORCEMENT READS (Users hub → 05)
//
//   GET /api/admin/penalties/       ?user_id= ?role= ?is_active=
//   GET /api/admin/suspensions/     ?user_id= ?business_id= ?scope= ?active=true
//   GET /api/admin/identity-bans/   BanClusters + linked IdentityBans
//   GET /api/admin/appeals/         ?status=pending
//
// ⚠️ The row shapes (and whether these endpoints paginate at all) are NOT
// confirmed. fetchEnforcementRows() therefore accepts a bare array, a
// DRF { count, next, results } page, or { results: { data } } / { data } (the
// support tickets endpoint nests like that), and follows `next` until it's
// null (capped). The raw first page is logged for every endpoint so the real
// shapes can be read straight off Metro; appeals are logged IN FULL.
//
// The writes (issue / void / lift / review) are in actionsApi.ts.
// ════════════════════════════════════════════════════════════════════════════

const ENFORCEMENT_MAX_PAGES = 20;

type QueryValue = string | number | boolean | undefined;

function buildQuery(params?: Record<string, QueryValue>): string {
  if (!params) return "";
  const parts = Object.entries(params)
    .filter(([, v]) => v !== undefined && v !== "")
    .map(([k, v]) => `${encodeURIComponent(k)}=${encodeURIComponent(String(v))}`);
  return parts.length ? `?${parts.join("&")}` : "";
}

/** DRF's absolute `next` can come back as http:// behind a proxy — keep only
 *  the path + query and re-use our own BASE_URL. */
function nextToPath(next: string): string {
  try {
    const u = new URL(next);
    return `${u.pathname}${u.search}`;
  } catch {
    return next;
  }
}

function pickRows<T>(data: any): T[] {
  if (Array.isArray(data)) return data as T[];
  if (Array.isArray(data?.results)) return data.results as T[];
  if (Array.isArray(data?.results?.data)) return data.results.data as T[];
  if (Array.isArray(data?.data)) return data.data as T[];
  return [];
}

async function fetchEnforcementRows<T>(
  basePath: string,
  accessToken: string,
  params: Record<string, QueryValue> | undefined,
  label: string,
  logMode: "sample" | "keys" | "full" = "sample",
): Promise<T[]> {
  let endpoint = `${basePath}${buildQuery(params)}`;
  const rows: T[] = [];

  for (let page = 1; page <= ENFORCEMENT_MAX_PAGES; page++) {
    console.log(`${LOG_TAG} 🌐 GET →`, endpoint);
    const data = await getJSON<any>(endpoint, accessToken);
    const pageRows = pickRows<T>(data);

    if (page === 1) {
      const topLevel = Array.isArray(data) ? "(bare array)" : Object.keys(data ?? {});
      if (logMode === "full") {
        console.log(
          `${LOG_TAG} ${label} — ⚠️ UNVERIFIED SHAPE, full body (page 1):`,
          JSON.stringify(data, null, 2),
        );
      } else if (logMode === "keys") {
        // Values are deliberately NOT logged (identifiers = PII).
        console.log(
          `${LOG_TAG} ${label} — ⚠️ UNVERIFIED SHAPE, top-level keys:`,
          topLevel,
          "| first row KEYS (values redacted):",
          pageRows[0] && typeof pageRows[0] === "object"
            ? Object.keys(pageRows[0] as object)
            : null,
        );
      } else {
        console.log(
          `${LOG_TAG} ${label} — ⚠️ UNVERIFIED SHAPE, top-level keys:`,
          topLevel,
          "| first row:",
          JSON.stringify(pageRows[0] ?? null, null, 2),
        );
      }
      if (pageRows.length === 0 && !Array.isArray(data)) {
        console.warn(
          `${LOG_TAG} ⚠️ ${label}: no rows found in the response — check the shape of the body`,
        );
      }
    } else if (logMode === "full") {
      console.log(
        `${LOG_TAG} ${label} — full body (page ${page}):`,
        JSON.stringify(data, null, 2),
      );
    }

    rows.push(...pageRows);
    const next: string | null | undefined = Array.isArray(data) ? null : data?.next;
    if (!next || pageRows.length === 0) break;
    endpoint = nextToPath(next);
  }

  // Overlapping pages can repeat a row — keep the first copy of each id.
  const seen = new Set<unknown>();
  const unique = rows.filter((r) => {
    const id = (r as { id?: unknown }).id;
    if (id === undefined || id === null) return true;
    if (seen.has(id)) return false;
    seen.add(id);
    return true;
  });

  console.log(`${LOG_TAG} ✅ ${label}: ${unique.length} row(s)`);
  return unique;
}

// ── GET /api/admin/penalties/ ───────────────────────────────────────────────
export function fetchPenalties(
  accessToken: string,
  filters?: PenaltyFilters,
): Promise<Penalty[]> {
  return fetchEnforcementRows<Penalty>(
    "/api/admin/penalties/",
    accessToken,
    filters as Record<string, QueryValue> | undefined,
    "⚖️ penalties",
  );
}

// ── GET /api/admin/suspensions/ ─────────────────────────────────────────────
export function fetchSuspensions(
  accessToken: string,
  filters?: SuspensionFilters,
): Promise<Suspension[]> {
  return fetchEnforcementRows<Suspension>(
    "/api/admin/suspensions/",
    accessToken,
    filters as Record<string, QueryValue> | undefined,
    "⛔ suspensions",
  );
}

// ── GET /api/admin/identity-bans/ ───────────────────────────────────────────
// NOT logged with values: the linked IdentityBans carry phones / emails /
// BVNs / NINs / bank accounts, which shouldn't be dumped to the console. Only
// the top-level keys and the first cluster's KEYS are logged.
export function fetchIdentityBans(accessToken: string): Promise<BanCluster[]> {
  return fetchEnforcementRows<BanCluster>(
    "/api/admin/identity-bans/",
    accessToken,
    undefined,
    "🚫 identity bans",
    "keys",
  );
}

// ── GET /api/admin/appeals/ ─────────────────────────────────────────────────
// Body not seen yet → logged IN FULL (every page) so the shape can be read
// off the console.
export function fetchAppeals(
  accessToken: string,
  filters?: AppealFilters,
): Promise<Appeal[]> {
  return fetchEnforcementRows<Appeal>(
    "/api/admin/appeals/",
    accessToken,
    filters as Record<string, QueryValue> | undefined,
    "📨 appeals",
    "full",
  );
}

export { AppDataApiError };

