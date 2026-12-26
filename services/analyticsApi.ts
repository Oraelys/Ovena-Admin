/**
 * services/analyticsApi.ts
 *
 * GET /api/admin/analytics/…  — read-only, so no idempotency concerns.
 * Same raw-text-first parsing + emoji-tagged logging as the other API files.
 */

import {
  AnalyticsPage,
  AnalyticsRange,
  CampaignPerformance,
  CouponUsage,
  MostOrderedFood,
  OperationalHealth,
  ReferralLeader,
  SalesOrdersResponse,
  SalesStatementRow,
  TopBusiness,
  TopCustomer,
  TopRider,
} from "../types/analytics";
import { SEARCH_PARAM } from "./searchConfig";

const BASE_URL = "https://ovena-backend-production.up.railway.app";

const LOG_TAG = "[analyticsApi]";

// ⚠️ UNVERIFIED: the docs say "custom periods" are supported but don't name
// the params. Change these two constants (and the 'custom' value below) if
// the backend expects something else.
const CUSTOM_START_PARAM = "from_date";
const CUSTOM_END_PARAM = "to_date";

export class AnalyticsApiError extends Error {
  status: number;
  endpoint: string;
  constructor(message: string, status: number, endpoint: string) {
    super(message);
    this.status = status;
    this.endpoint = endpoint;
    this.name = "AnalyticsApiError";
  }
}

type Params = Record<string, string | number | undefined | null>;

function buildQuery(params: Params): string {
  const parts = Object.entries(params)
    .filter(([, v]) => v !== undefined && v !== null && v !== "")
    .map(
      ([k, v]) => `${encodeURIComponent(k)}=${encodeURIComponent(String(v))}`,
    );
  return parts.length ? `?${parts.join("&")}` : "";
}

function rangeParams(range: AnalyticsRange): Params {
  if (range.period === "custom" && range.start && range.end) {
    return {
      period: "custom",
      [CUSTOM_START_PARAM]: range.start,
      [CUSTOM_END_PARAM]: range.end,
    };
  }
  return { period: range.period === "custom" ? "1m" : range.period };
}

async function getJSON<T>(
  path: string,
  params: Params,
  accessToken: string,
): Promise<T> {
  const endpoint = `${path}${buildQuery(params)}`;
  console.log(`${LOG_TAG} 🌐 GET →`, endpoint);

  const res = await fetch(`${BASE_URL}${endpoint}`, {
    headers: { Authorization: `Bearer ${accessToken}` },
  });

  const rawText = await res.text();
  let data: any;
  try {
    data = rawText ? JSON.parse(rawText) : {};
  } catch {
    console.error(
      `${LOG_TAG} ❌ Non-JSON response body [${endpoint}]:`,
      rawText.slice(0, 300),
    );
    throw new AnalyticsApiError(
      `Server returned a non-JSON response (HTTP ${res.status}) for ${path}.`,
      res.status,
      endpoint,
    );
  }

  if (!res.ok) {
    console.error(
      `${LOG_TAG} ❌ Failed [${endpoint}]:`,
      JSON.stringify(data, null, 2),
    );
    const message =
      data?.message ??
      data?.detail ??
      `Request failed (${res.status}) for ${path}`;
    throw new AnalyticsApiError(message, res.status, endpoint);
  }

  return data as T;
}

export interface PageParams {
  limit: number;
  offset: number;
  /** Free-text query for the server (see services/searchConfig.ts). Omitted
   *  from the request when empty. */
  search?: string;
}

// ── Non-paginated ───────────────────────────────────────────────────────────
export const fetchSalesOrders = (token: string, range: AnalyticsRange) =>
  getJSON<SalesOrdersResponse>(
    "/api/admin/analytics/sales-orders/",
    rangeParams(range),
    token,
  );

export const fetchOperationalHealth = (token: string, range: AnalyticsRange) =>
  getJSON<OperationalHealth>(
    "/api/admin/analytics/operational-health/",
    rangeParams(range),
    token,
  );

// ── Paginated ───────────────────────────────────────────────────────────────
export const fetchMostOrderedFood = (
  token: string,
  range: AnalyticsRange,
  p: PageParams,
) =>
  getJSON<AnalyticsPage<MostOrderedFood>>(
    "/api/admin/analytics/most-ordered-food/",
    { ...rangeParams(range), limit: p.limit, offset: p.offset, [SEARCH_PARAM]: p.search },
    token,
  );

export const fetchSalesStatement = (
  token: string,
  range: AnalyticsRange,
  p: PageParams,
) =>
  getJSON<AnalyticsPage<SalesStatementRow>>(
    "/api/admin/analytics/sales-statement/",
    { ...rangeParams(range), limit: p.limit, offset: p.offset, [SEARCH_PARAM]: p.search },
    token,
  );

/** sortBy: revenue | orders | rating */
export const fetchTopBusinesses = (
  token: string,
  range: AnalyticsRange,
  p: PageParams,
  sortBy = "revenue",
) =>
  getJSON<AnalyticsPage<TopBusiness>>(
    "/api/admin/analytics/top-businesses/",
    {
      ...rangeParams(range),
      sort_by: sortBy,
      limit: p.limit,
      offset: p.offset, [SEARCH_PARAM]: p.search,
    },
    token,
  );

/** sortBy: spend | orders */
export const fetchTopCustomers = (
  token: string,
  range: AnalyticsRange,
  p: PageParams,
  sortBy = "spend",
) =>
  getJSON<AnalyticsPage<TopCustomer>>(
    "/api/admin/analytics/top-customers/",
    {
      ...rangeParams(range),
      sort_by: sortBy,
      limit: p.limit,
      offset: p.offset, [SEARCH_PARAM]: p.search,
    },
    token,
  );

/** sortBy: deliveries | earnings | rating */
export const fetchTopRiders = (
  token: string,
  range: AnalyticsRange,
  p: PageParams,
  sortBy = "deliveries",
) =>
  getJSON<AnalyticsPage<TopRider>>(
    "/api/admin/analytics/top-riders/",
    {
      ...rangeParams(range),
      sort_by: sortBy,
      limit: p.limit,
      offset: p.offset, [SEARCH_PARAM]: p.search,
    },
    token,
  );

// ── Marketing ───────────────────────────────────────────────────────────────
// ⚠️ UNVERIFIED: do these endpoints accept `period` / `from_date` / `to_date`?
// The samples came back with period.label "all" when none was sent. Flip a
// flag to false if the backend ignores the range (or rejects it).
// coupon-usage is a live snapshot (uses vs max_uses) → never sends a range.
const CAMPAIGNS_USE_RANGE = true;
const REFERRALS_USE_RANGE = true;

const maybeRange = (use: boolean, range: AnalyticsRange): Params =>
  use ? rangeParams(range) : {};

/** Response also carries `summary` (CampaignSummary) at the top level. */
export const fetchCampaignPerformance = (
  token: string,
  range: AnalyticsRange,
  p: PageParams,
) =>
  getJSON<AnalyticsPage<CampaignPerformance>>(
    "/api/admin/marketing/campaign-performance/",
    {
      ...maybeRange(CAMPAIGNS_USE_RANGE, range),
      limit: p.limit,
      offset: p.offset, [SEARCH_PARAM]: p.search,
    },
    token,
  );

export const fetchCouponUsage = (
  token: string,
  _range: AnalyticsRange,
  p: PageParams,
) =>
  getJSON<AnalyticsPage<CouponUsage>>(
    "/api/admin/marketing/coupon-usage/",
    { limit: p.limit, offset: p.offset, [SEARCH_PARAM]: p.search },
    token,
  );

export const fetchReferralLeaderboard = (
  token: string,
  range: AnalyticsRange,
  p: PageParams,
) =>
  getJSON<AnalyticsPage<ReferralLeader>>(
    "/api/admin/marketing/referral-leaderboard/",
    {
      ...maybeRange(REFERRALS_USE_RANGE, range),
      limit: p.limit,
      offset: p.offset, [SEARCH_PARAM]: p.search,
    },
    token,
  );
