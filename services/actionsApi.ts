/**
 * services/actionsApi.ts
 *
 * Houses support-ticket ACTIONS — requests that require caller-supplied
 * inputs (pagination params, message bodies) — as opposed to appDataApi.ts,
 * which only does the passive, parameterless 10-endpoint bootstrap fetch.
 *
 * Mirrors the driver app's AppDataApiError/DriverActionsApiError split:
 * same convention, applied here as AppDataApiError (passive) vs.
 * SupportActionsApiError (active) so a failure's origin is identifiable
 * from its error class alone, not just its message.
 *
 *
 * Endpoints covered:
 *   GET  /api/admin/support/tickets/                 (paginated, limit+offset)
 *   GET  /api/admin/support/tickets/{id}/messages/    (paginated, limit+offset)
 *   POST /api/admin/support/tickets/{id}/messages/    (send message + attachments)
 *  POST /api/admin/support/tickets/{id}/close/       (close ticket)
 * POST /api/admin/support/tickets/{id}/reopen/      (reopen ticket)
 * POST /api/admin/support/tickets/{id}/assign/      (assign ticket to agent)
 *  POST /api/admin/change-password/                  (change admin password)
 * POST /api/admin/logout/                           (server-side logout)
 *
 *
 * Same raw-text-first parsing + emoji-tagged console logging convention as
 * appDataApi.ts and authApi.ts, so Metro logs read consistently across files.
 */

import {
  Coupon,
  CreateCouponPayload,
  CreateSpinWheelPayload,
  PaginatedResponse,
  SendTicketMessagePayload,
  SpinWheel,
  SpinWheelDetail,
  SupportTicket,
  TicketMessage,
  TicketMessagesResponse,
  UpdateCouponPayload,
} from "../types/appData";

import {
  AdminSettingsPatch,
  UpdateAdminSettingsResponse,
} from "../types/adminSettings";
import { OwnerRole, TicketPriority, TicketStatus } from "../types/appData";
import {
  BusinessOnboardingResponse,
  BusinessStatusAction,
  BusinessStatusResponse,
} from "../types/businessManagement";
import {
  ApproveDriverResponse,
  DriverStatusAction,
  DriverStatusResponse,
  ReviewDocumentPayload,
  ReviewDocumentResponse,
} from "../types/driverManagement";
import { appendSearch } from "./searchConfig";
import {
  EnforcementActionResponse,
  IssueIdentityBanPayload,
  IssuePenaltyPayload,
  IssueSuspensionPayload,
  ReviewAppealPayload,
} from "../types/enforcement";
import {
  BusinessCommission,
  CreditWalletPayload,
  CreditWalletResponse,
  UpdateCommissionResponse,
  BankSyncResponse,
  UpdateRoutingPayload,
  UpdateRoutingResponse,
} from "../types/finance";
import {
  SendNotificationBody,
  SendNotificationResponse,
} from "../types/notifications";
import {
  ResetPasswordResponse,
  UpdateUserStatusPayload,
  UpdateUserStatusResponse,
} from "../types/userActions";

const BASE_URL = "https://ovena-backend-production.up.railway.app";
const LOG_TAG = "[ActionsApi]";

class SupportActionsApiError extends Error {
  status: number;
  endpoint: string;
  constructor(message: string, status: number, endpoint: string) {
    super(message);
    this.status = status;
    this.endpoint = endpoint;
    this.name = "SupportActionsApiError";
  }
}

// ── Shared raw-text-first GET helper (local to this file — actions have
// their own error type, so this intentionally doesn't import appDataApi's
// internal getJSON) ──────────────────────────────────────────────────────
async function getJSON<T>(endpoint: string, accessToken: string): Promise<T> {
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
    throw new SupportActionsApiError(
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
    const message =
      data?.message ??
      data?.detail ??
      `Request failed (${res.status}) for ${endpoint}`;
    throw new SupportActionsApiError(message, res.status, endpoint);
  }

  return data as T;
}

// ── GET /api/admin/support/tickets/?limit=&offset= ─────────────────────────

export interface FetchSupportTicketsParams {
  /** Results per page. Maps to the backend's `limit` query param. */
  limit?: number;
  /** Index to start from. Maps to the backend's `offset` query param. */
  offset?: number;
  /** Free-text query, sent to the server (see services/searchConfig.ts). */
  search?: string;
}

export async function fetchSupportTickets(
  accessToken: string,
  { limit = 20, offset = 0, search }: FetchSupportTicketsParams = {},
): Promise<PaginatedResponse<SupportTicket>> {
  const endpoint = appendSearch(
    `/api/admin/support/tickets/?limit=${limit}&offset=${offset}`,
    search,
  );
  console.log(`${LOG_TAG} 🌐 GET →`, endpoint);
  const data = await getJSON<PaginatedResponse<SupportTicket>>(
    endpoint,
    accessToken,
  );
  console.log(
    `${LOG_TAG} 🎫 tickets (${data.count} total, ${data.results.length} on this page)`,
  );
  return data;
}

// ── GET /api/admin/support/tickets/{id}/messages/ ──────────────────────────

export interface FetchTicketMessagesParams {
  limit?: number;
  offset?: number;
}

export async function fetchTicketMessages(
  ticketId: string,
  accessToken: string,
  { limit, offset }: FetchTicketMessagesParams = {},
): Promise<TicketMessage[]> {
  const query = new URLSearchParams();
  if (limit !== undefined) query.set("limit", String(limit));
  if (offset !== undefined) query.set("offset", String(offset));
  const qs = query.toString();

  const endpoint = `/api/admin/support/tickets/${ticketId}/messages/${qs ? `?${qs}` : ""}`;
  console.log(`${LOG_TAG} 🌐 GET →`, endpoint);

  const data = await getJSON<TicketMessagesResponse>(endpoint, accessToken);
  const messages = data?.results?.data ?? [];

  console.log(
    `${LOG_TAG} 💬 messages for ticket ${ticketId} (${data.count} total, ${messages.length} in payload):`,
    messages,
  );

  return messages;
}

// ── POST /api/admin/support/tickets/{id}/messages/ ─────────────────────────

/**
 * Confirmed request shape: { id: string, message: string, attachments: string[] }
 *
 * ⚠️ Two things not yet confirmed against a live response:
 *  1. What `id` is for — sent here as a client-generated key, most likely
 *     functioning as an idempotency key. If the backend validates/uses it
 *     differently, the error log below will surface the real complaint.
 *  2. `attachments` are almost certainly attachment IDs from a SEPARATE
 *     upload endpoint (not raw files/URLs) — no upload endpoint has been
 *     provided yet, so callers here only pass IDs already obtained elsewhere.
 */
function generateClientMessageId(): string {
  return `msg_${Date.now()}_${Math.random().toString(36).slice(2, 10)}`;
}

export async function sendTicketMessage(
  ticketId: string,
  payload: { message: string; attachments?: string[] },
  accessToken: string,
): Promise<TicketMessage> {
  const endpoint = `/api/admin/support/tickets/${ticketId}/messages/`;

  const body: SendTicketMessagePayload = {
    id: generateClientMessageId(),
    message: payload.message,
    attachments: payload.attachments ?? [],
  };

  console.log(`${LOG_TAG} 🌐 POST →`, endpoint, `[client id ${body.id}]`);

  const res = await fetch(`${BASE_URL}${endpoint}`, {
    method: "POST",
    headers: {
      Authorization: `Bearer ${accessToken}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify(body),
  });

  const rawText = await res.text();
  let data: any;
  try {
    data = rawText ? JSON.parse(rawText) : {};
  } catch {
    console.error(
      `${LOG_TAG} ❌ Non-JSON response body [POST ${endpoint}]:`,
      rawText.slice(0, 300),
    );
    throw new SupportActionsApiError(
      `Server returned a non-JSON response (HTTP ${res.status}) for ${endpoint}.`,
      res.status,
      endpoint,
    );
  }

  if (!res.ok) {
    console.error(
      `${LOG_TAG} ❌ Failed to send message [${endpoint}] — check if 'id' or 'attachments' failed validation:`,
      JSON.stringify(data, null, 2),
    );
    const message =
      data?.message ?? data?.detail ?? `Failed to send message (${res.status})`;
    throw new SupportActionsApiError(message, res.status, endpoint);
  }

  const saved: TicketMessage = data?.data ?? data;
  console.log(
    `${LOG_TAG} ✅ Message sent [ticket ${ticketId}] — ⚠️ response shape unverified:`,
    saved,
  );
  return saved;
}

export { SupportActionsApiError };

class CouponsActionsApiError extends Error {
  status: number;
  endpoint: string;
  constructor(message: string, status: number, endpoint: string) {
    super(message);
    this.status = status;
    this.endpoint = endpoint;
    this.name = "CouponsActionsApiError";
  }
}

function buildCouponBody(
  payload: CreateCouponPayload,
): Record<string, unknown> {
  const body: Record<string, unknown> = {
    code: payload.code,
    description: payload.description,
    coupon_type: payload.coupon_type,
    scope: payload.scope,
    discount_type: payload.discount_type,
    discount_value: payload.discount_value,
    max_uses: payload.max_uses,
    valid_from: payload.valid_from,
    valid_until: payload.valid_until,
    is_reward: payload.is_reward ?? false,
  };

  (
    ["item", "buy_amount", "get_amount", "buy_item", "get_item"] as const
  ).forEach((key) => {
    const value = payload[key];
    if (value !== undefined && value !== null && (value as any) !== "") {
      body[key] = value;
    }
  });

  return body;
}

async function postOrPutJSON(
  method: "POST" | "PUT",
  endpoint: string,
  body: Record<string, unknown>,
  accessToken: string,
): Promise<any> {
  console.log(
    `${LOG_TAG} 🌐 ${method} →`,
    endpoint,
    JSON.stringify(body, null, 2),
  );

  const res = await fetch(`${BASE_URL}${endpoint}`, {
    method,
    headers: {
      Authorization: `Bearer ${accessToken}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify(body),
  });

  const rawText = await res.text();
  let data: any;
  try {
    data = rawText ? JSON.parse(rawText) : {};
  } catch {
    console.error(
      `${LOG_TAG} ❌ Non-JSON response body [${method} ${endpoint}]:`,
      rawText.slice(0, 300),
    );
    throw new CouponsActionsApiError(
      `Server returned a non-JSON response (HTTP ${res.status}) for ${endpoint}.`,
      res.status,
      endpoint,
    );
  }

  if (!res.ok) {
    console.error(
      `${LOG_TAG} ❌ Failed [${method} ${endpoint}]:`,
      JSON.stringify(data, null, 2),
    );
    const message =
      data?.message ??
      data?.detail ??
      `Request failed (${res.status}) for ${endpoint}`;
    throw new CouponsActionsApiError(message, res.status, endpoint);
  }

  return data;
}

export async function createCoupon(
  payload: CreateCouponPayload,
  accessToken: string,
): Promise<Coupon> {
  const data = await postOrPutJSON(
    "POST",
    "/api/admin/coupons/create/",
    buildCouponBody(payload),
    accessToken,
  );
  console.log(`${LOG_TAG} ✅ Coupon created:`, data);
  return data as Coupon;
}

export async function updateCoupon(
  id: number | string,
  payload: UpdateCouponPayload,
  accessToken: string,
): Promise<Coupon> {
  const data = await postOrPutJSON(
    "PUT",
    `/api/admin/coupons/update/${id}/`,
    buildCouponBody(payload),
    accessToken,
  );
  console.log(`${LOG_TAG} ✅ Coupon updated [id ${id}]:`, data);
  return data as Coupon;
}

export { CouponsActionsApiError };

// ... existing SupportActionsApiError, getJSON, fetchSupportTickets,
// fetchTicketMessages, sendTicketMessage, CouponsActionsApiError,
// buildCouponBody, postOrPutJSON, createCoupon, updateCoupon unchanged ...

// ── GET /api/admin/coupons/wheel/all/ ───────────────────────────────────────
export async function fetchAllSpinWheels(
  accessToken: string,
): Promise<PaginatedResponse<SpinWheel>> {
  const endpoint = "/api/admin/coupons/wheel/all/";
  console.log(`${LOG_TAG} 🌐 GET →`, endpoint);
  const data = await getJSON<PaginatedResponse<SpinWheel>>(
    endpoint,
    accessToken,
  );
  console.log(
    `${LOG_TAG} 🎡 wheels (${data.count} total, ${data.results.length} on this page):`,
    data,
  );
  return data;
}

// ── GET /api/admin/coupons/wheel/{id}/ ──────────────────────────────────────
export async function fetchSpinWheelDetail(
  id: number | string,
  accessToken: string,
): Promise<SpinWheelDetail> {
  const endpoint = `/api/admin/coupons/wheel/${id}/`;
  console.log(`${LOG_TAG} 🌐 GET →`, endpoint);
  const data = await getJSON<SpinWheelDetail>(endpoint, accessToken);
  console.log(
    `${LOG_TAG} 🎡 wheel detail [id ${id}] (${data.coupons?.length ?? 0} coupons):`,
    data,
  );
  return data;
}

// ── POST /api/admin/coupons/wheel/create/ ───────────────────────────────────
export async function createSpinWheel(
  payload: CreateSpinWheelPayload,
  accessToken: string,
): Promise<SpinWheel> {
  const body: Record<string, unknown> = {
    max_entries_amount: payload.max_entries_amount,
    is_active: payload.is_active,
    coupon_ids: payload.coupon_ids,
  };

  const data = await postOrPutJSON(
    "POST",
    "/api/admin/coupons/wheel/create/",
    body,
    accessToken,
  );
  console.log(`${LOG_TAG} ✅ Spinwheel created:`, data);
  return data as SpinWheel;
}

// ── POST /api/admin/support/tickets/{id}/assign/ ───────────────────────────
// ── POST /api/admin/support/tickets/{id}/close/ ────────────────────────────
// ── POST /api/admin/support/tickets/{id}/reopen/ ───────────────────────────

/**
 * All three share the Swagger ticket-resource body. Notes:
 *
 *  1. `description` is required by Swagger but isn't on list rows — sent as
 *     ''. If the backend rejects it, the field error is now surfaced in the
 *     thrown message (see ticketPost).
 *  2. `assigned_to` / `assigned_identifier` aren't in the Swagger schema —
 *     sent anyway on purpose. Remove the two lines in buildTicketActionBody
 *     if a strict backend ever rejects unknown keys.
 *  3. ASSIGN additionally needs `user_id` — the agent the ticket is being
 *     assigned to. The backend answers 400 {"user_id": ["This field is
 *     required."]} without it (assignTicket adds it; close / reopen don't).
 */
export interface TicketActionPayload {
  id: string;
  category: string;
  subject: string;
  description: string;
  status: TicketStatus;
  priority: TicketPriority;
  is_blocking: boolean;
  closed_at: string | null;
  owner_role: OwnerRole;
  assigned_to?: number | null;
  assigned_identifier?: string | null;
  /** Assign only: the id of the agent taking the ticket. */
  user_id?: number;
}

export interface TicketAssignee {
  id: number;
  identifier: string; // email / phone shown in the UI
}

function buildTicketActionBody(
  ticket: SupportTicket,
  status: TicketStatus,
  closedAt: string | null,
  assignee?: TicketAssignee | null,
): TicketActionPayload {
  return {
    id: ticket.id,
    category: ticket.category,
    subject: ticket.subject,
    description: "", // ⚠️ see note 1
    status,
    priority: ticket.priority,
    is_blocking: ticket.is_blocking,
    closed_at: closedAt,
    owner_role: ticket.owner_role,
    assigned_to: assignee ? assignee.id : (ticket.assigned_to ?? null),
    assigned_identifier: assignee
      ? assignee.identifier
      : (ticket.assigned_identifier ?? null),
  };
}

// Always throws SupportActionsApiError (postOrPutJSON throws the coupons
// error class, which hid the backend's real message from support.tsx).
async function ticketPost(
  endpoint: string,
  body: TicketActionPayload,
  accessToken: string,
): Promise<any> {
  console.log(`${LOG_TAG} 🌐 POST →`, endpoint, JSON.stringify(body, null, 2));

  const res = await fetch(`${BASE_URL}${endpoint}`, {
    method: "POST",
    headers: {
      Authorization: `Bearer ${accessToken}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify(body),
  });

  const rawText = await res.text();
  let data: any;
  try {
    data = rawText ? JSON.parse(rawText) : {};
  } catch {
    console.error(
      `${LOG_TAG} ❌ Non-JSON response body [POST ${endpoint}]:`,
      rawText.slice(0, 300),
    );
    throw new SupportActionsApiError(
      `Server returned a non-JSON response (HTTP ${res.status}) for ${endpoint}.`,
      res.status,
      endpoint,
    );
  }

  if (!res.ok) {
    console.error(
      `${LOG_TAG} ❌ Failed [POST ${endpoint}]:`,
      JSON.stringify(data, null, 2),
    );
    // DRF field errors look like { "description": ["..."] } — render readably.
    const fieldErrors =
      data && typeof data === "object" && !data.message && !data.detail
        ? Object.entries(data)
            .map(
              ([k, v]) => `${k}: ${Array.isArray(v) ? v.join(" ") : String(v)}`,
            )
            .join("\n")
        : "";
    const message =
      data?.message ??
      data?.detail ??
      (fieldErrors || `Request failed (${res.status}) for ${endpoint}`);
    throw new SupportActionsApiError(message, res.status, endpoint);
  }

  return data;
}

export async function assignTicket(
  ticket: SupportTicket,
  assignee: TicketAssignee,
  accessToken: string,
): Promise<SupportTicket> {
  const endpoint = `/api/admin/support/tickets/${ticket.id}/assign/`;
  const body: TicketActionPayload = {
    ...buildTicketActionBody(
      ticket,
      ticket.status,
      ticket.closed_at ?? null,
      assignee,
    ),
    user_id: assignee.id,
  };
  const data = await ticketPost(endpoint, body, accessToken);
  console.log(
    `${LOG_TAG} ✅ Ticket assigned [id ${ticket.id}] → ${assignee.id}:`,
    data,
  );
  return (data?.data ?? data) as SupportTicket;
}

export async function closeTicket(
  ticket: SupportTicket,
  accessToken: string,
): Promise<SupportTicket> {
  const endpoint = `/api/admin/support/tickets/${ticket.id}/close/`;
  const body = buildTicketActionBody(
    ticket,
    "closed",
    new Date().toISOString(),
  );
  const data = await ticketPost(endpoint, body, accessToken);
  console.log(`${LOG_TAG} ✅ Ticket closed [id ${ticket.id}]:`, data);
  return (data?.data ?? data) as SupportTicket;
}

export async function reopenTicket(
  ticket: SupportTicket,
  accessToken: string,
): Promise<SupportTicket> {
  const endpoint = `/api/admin/support/tickets/${ticket.id}/reopen/`;
  const body = buildTicketActionBody(ticket, "open", null);
  const data = await ticketPost(endpoint, body, accessToken);
  console.log(`${LOG_TAG} ✅ Ticket reopened [id ${ticket.id}]:`, data);
  return (data?.data ?? data) as SupportTicket;
}

// ── POST /api/admin/change-password/ ────────────────────────────────────────
export interface ChangePasswordPayload {
  password: string; // current password
  new_password: string;
}

export async function changeAdminPassword(
  payload: ChangePasswordPayload,
  accessToken: string,
): Promise<void> {
  const endpoint = "/api/admin/change-password/";
  await postOrPutJSON(
    "POST",
    endpoint,
    payload as unknown as Record<string, unknown>,
    accessToken,
  );
  console.log(`${LOG_TAG} ✅ Password changed`);
}

// ── POST /api/admin/logout/ ─────────────────────────────────────────────────
export async function adminLogoutRequest(accessToken: string): Promise<void> {
  const endpoint = "/api/admin/logout/";
  try {
    await postOrPutJSON("POST", endpoint, {}, accessToken);
    console.log(`${LOG_TAG} ✅ Server-side logout confirmed`);
  } catch (err) {
    // Don't let a failed network call trap the admin in a signed-in state —
    // local cleanup proceeds regardless.
    console.warn(
      `${LOG_TAG} ⚠️ Server logout failed, proceeding with local cleanup anyway:`,
      err,
    );
  }
}

// ════════════════════════════════════════════════════════════════════════════
// FINANCE ACTIONS
//
//   POST /api/admin/users/{user_id}/credit-wallet/                  (FINANCE, ADMIN, OWNER)
//   GET  /api/admin/employees/businesses/{business_id}/commission/   (any admin)
//   POST /api/admin/employees/businesses/{business_id}/commission/   (FINANCE, ADMIN, OWNER, OPERATIONS)
//
// (The read-only GET /api/admin/finance/dashboard/ lives in appDataApi.ts.)
//
// ⚠️ ALL response shapes are UNVERIFIED — typed from the Swagger report.
// Logs are kept active so the real payloads show up in Metro.
// ════════════════════════════════════════════════════════════════════════════

class FinanceActionsApiError extends Error {
  status: number;
  endpoint: string;
  constructor(message: string, status: number, endpoint: string) {
    super(message);
    this.status = status;
    this.endpoint = endpoint;
    this.name = "FinanceActionsApiError";
  }
}

// Handles GET (no body) and POST in one place so finance failures always
// surface as FinanceActionsApiError — the shared postOrPutJSON above throws
// CouponsActionsApiError, which would mislabel the origin of a finance error.
async function financeRequest<T>(
  method: "GET" | "POST" | "PATCH",
  endpoint: string,
  accessToken: string,
  body?: Record<string, unknown>,
): Promise<T> {
  console.log(
    `${LOG_TAG} 🌐 ${method} →`,
    endpoint,
    body ? JSON.stringify(body, null, 2) : "",
  );

  const res = await fetch(`${BASE_URL}${endpoint}`, {
    method,
    headers: {
      Authorization: `Bearer ${accessToken}`,
      ...(body ? { "Content-Type": "application/json" } : {}),
    },
    body: body ? JSON.stringify(body) : undefined,
  });

  const rawText = await res.text();
  let data: any;
  try {
    data = rawText ? JSON.parse(rawText) : {};
  } catch {
    console.error(
      `${LOG_TAG} ❌ Non-JSON response body [${method} ${endpoint}]:`,
      rawText.slice(0, 300),
    );
    throw new FinanceActionsApiError(
      `Server returned a non-JSON response (HTTP ${res.status}) for ${endpoint}.`,
      res.status,
      endpoint,
    );
  }

  if (!res.ok) {
    console.error(
      `${LOG_TAG} ❌ Failed [${method} ${endpoint}]:`,
      JSON.stringify(data, null, 2),
    );
    // message → detail → flattened DRF field errors → generic.
    const message = enforcementErrorMessage(data, res.status, endpoint);
    throw new FinanceActionsApiError(message, res.status, endpoint);
  }

  return data as T;
}

// ── POST /api/admin/users/{user_id}/credit-wallet/ ──────────────────────────
// Money movement. The Swagger spec shows no idempotency key, so callers
// must guard against double-submits (the finance screen disables the
// button while in flight and asks for confirmation first).
export async function creditUserWallet(
  userId: number | string,
  payload: CreditWalletPayload,
  accessToken: string,
): Promise<CreditWalletResponse> {
  const body: Record<string, unknown> = {
    amount_ngn: payload.amount_ngn,
    reason: payload.reason,
  };
  if (payload.notes && payload.notes.trim()) body.notes = payload.notes.trim();

  const data = await financeRequest<CreditWalletResponse>(
    "POST",
    `/api/admin/users/${userId}/credit-wallet/`,
    accessToken,
    body,
  );
  console.log(
    `${LOG_TAG} ✅ Wallet credited [user ${userId}] — ⚠️ UNVERIFIED SHAPE:`,
    JSON.stringify(data, null, 2),
  );
  return data;
}

// ── PATCH /api/admin/payments/gateways/ ─────────────────────────────────────
// Switches which gateway takes NEW checkouts and/or sends payouts. OWNER and
// ADMIN only (a 403 for anyone else surfaces as the backend's own message).
// A 400 comes back when the target gateway isn't configured or when neither
// field is supplied. Takes effect immediately for real money, so the screen
// confirms first; this function refuses an empty request itself.
// ⚠️ The response's `config` is shown empty in the backend notes — callers
// re-fetch the config when it has no gateways.
export async function updatePaymentRouting(
  payload: UpdateRoutingPayload,
  accessToken: string,
): Promise<UpdateRoutingResponse> {
  const endpoint = "/api/admin/payments/gateways/";
  const body: Record<string, unknown> = {};
  if (payload.checkout_provider) body.checkout_provider = payload.checkout_provider;
  if (payload.payout_provider) body.payout_provider = payload.payout_provider;
  if (Object.keys(body).length === 0) {
    throw new FinanceActionsApiError(
      "Choose a checkout or payout provider to switch.",
      400,
      endpoint,
    );
  }

  const data = await financeRequest<UpdateRoutingResponse>(
    "PATCH",
    endpoint,
    accessToken,
    body,
  );
  console.log(
    `${LOG_TAG} ✅ Payment routing updated — response:`,
    JSON.stringify({ detail: data.detail, updated: data.updated }),
  );
  return data;
}

// ── GET /api/admin/banks/sync/ ───────────────────────────────────────────────
// A GET that DOES something: pulls Paystack's bank list into Bank and — when
// both Korapay keys are configured — fills in Bank.korapay_code wherever
// Korapay's code differs from Paystack's. Idempotent; response is just
// { detail: "Successfully synced banks." }. Can take a few seconds (two
// outbound calls), so callers show a spinner.
export async function syncBanks(accessToken: string): Promise<BankSyncResponse> {
  const data = await financeRequest<BankSyncResponse>(
    "GET",
    "/api/admin/banks/sync/",
    accessToken,
  );
  console.log(`${LOG_TAG} 🏦 Banks synced — response:`, JSON.stringify(data));
  return data;
}

// ── GET /api/admin/employees/businesses/{business_id}/commission/ ──────────
export async function fetchBusinessCommission(
  businessId: number | string,
  accessToken: string,
): Promise<BusinessCommission> {
  const data = await financeRequest<BusinessCommission>(
    "GET",
    `/api/admin/employees/businesses/${businessId}/commission/`,
    accessToken,
  );
  console.log(
    `${LOG_TAG} 🏢 commission [business ${businessId}] — ⚠️ UNVERIFIED SHAPE:`,
    JSON.stringify(data, null, 2),
  );
  return data;
}

// ── POST /api/admin/employees/businesses/{business_id}/commission/ ─────────
export async function updateBusinessCommission(
  businessId: number | string,
  commissionRate: string, // percent as decimal string, e.g. "12.50"
  accessToken: string,
): Promise<UpdateCommissionResponse> {
  const data = await financeRequest<UpdateCommissionResponse>(
    "POST",
    `/api/admin/employees/businesses/${businessId}/commission/`,
    accessToken,
    // The endpoint spec lists business_id in the body as well as the path.
    { business_id: Number(businessId), commission_rate: commissionRate },
  );
  console.log(
    `${LOG_TAG} ✅ Commission updated [business ${businessId}] — ⚠️ UNVERIFIED SHAPE:`,
    JSON.stringify(data, null, 2),
  );
  return data;
}

export { FinanceActionsApiError };

// ════════════════════════════════════════════════════════════════════════════
// USER ACCOUNT ACTIONS
//
//   POST  /api/admin/users/{user_id}/reset-password/  (SUPPORT, SUPERVISOR, ADMIN, OWNER)
//   PATCH /api/admin/users/{user_id}/status/          (SUPERVISOR, ADMIN, OWNER, OPERATIONS)
//
// ⚠️ Response shapes UNVERIFIED (typed from the Swagger report).
//
// 🔒 Both request and response here can carry passwords, so every log in
// this section goes through redact(): any key containing "password" is
// printed as "***". Don't add logs that bypass it.
// ════════════════════════════════════════════════════════════════════════════

class UserActionsApiError extends Error {
  status: number;
  endpoint: string;
  constructor(message: string, status: number, endpoint: string) {
    super(message);
    this.status = status;
    this.endpoint = endpoint;
    this.name = "UserActionsApiError";
  }
}

const SENSITIVE_KEY = /password/i;

function redact(value: unknown): unknown {
  if (Array.isArray(value)) return value.map(redact);
  if (value && typeof value === "object") {
    return Object.fromEntries(
      Object.entries(value as Record<string, unknown>).map(([k, v]) => [
        k,
        SENSITIVE_KEY.test(k) ? "***" : redact(v),
      ]),
    );
  }
  return value;
}

async function userActionRequest<T>(
  method: "POST" | "PATCH",
  endpoint: string,
  accessToken: string,
  body: Record<string, unknown>,
): Promise<T> {
  console.log(
    `${LOG_TAG} 🌐 ${method} →`,
    endpoint,
    JSON.stringify(redact(body)),
  );

  const res = await fetch(`${BASE_URL}${endpoint}`, {
    method,
    headers: {
      Authorization: `Bearer ${accessToken}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify(body),
  });

  const rawText = await res.text();
  let data: any;
  try {
    data = rawText ? JSON.parse(rawText) : {};
  } catch {
    console.error(
      `${LOG_TAG} ❌ Non-JSON response body [${method} ${endpoint}] (HTTP ${res.status})`,
    );
    throw new UserActionsApiError(
      `Server returned a non-JSON response (HTTP ${res.status}) for ${endpoint}.`,
      res.status,
      endpoint,
    );
  }

  if (!res.ok) {
    console.error(
      `${LOG_TAG} ❌ Failed [${method} ${endpoint}]:`,
      JSON.stringify(redact(data), null, 2),
    );
    const message =
      data?.message ??
      data?.detail ??
      `Request failed (${res.status}) for ${endpoint}`;
    throw new UserActionsApiError(message, res.status, endpoint);
  }

  return data as T;
}

// ── POST /api/admin/users/{user_id}/reset-password/ ─────────────────────────
// `newPassword` empty / whitespace-only / undefined → omitted from the body,
// so the server generates a secure 12-character password.
export async function resetUserPassword(
  userId: number | string,
  newPassword: string | undefined,
  accessToken: string,
): Promise<ResetPasswordResponse> {
  const body: Record<string, unknown> =
    newPassword && newPassword.trim() ? { new_password: newPassword } : {};

  const data = await userActionRequest<ResetPasswordResponse>(
    "POST",
    `/api/admin/users/${userId}/reset-password/`,
    accessToken,
    body,
  );
  console.log(
    `${LOG_TAG} ✅ Password reset [user ${userId}] — ⚠️ UNVERIFIED SHAPE:`,
    JSON.stringify(redact(data), null, 2),
  );
  return data;
}

// ── PATCH /api/admin/users/{user_id}/status/ ────────────────────────────────
export async function updateUserStatus(
  userId: number | string,
  payload: UpdateUserStatusPayload,
  accessToken: string,
): Promise<UpdateUserStatusResponse> {
  const body: Record<string, unknown> = { is_active: payload.is_active };
  if (payload.reason && payload.reason.trim())
    body.reason = payload.reason.trim();

  const data = await userActionRequest<UpdateUserStatusResponse>(
    "PATCH",
    `/api/admin/users/${userId}/status/`,
    accessToken,
    body,
  );
  console.log(
    `${LOG_TAG} ✅ Status updated [user ${userId}] — ⚠️ UNVERIFIED SHAPE:`,
    JSON.stringify(redact(data), null, 2),
  );
  return data;
}

export { UserActionsApiError };

// ════════════════════════════════════════════════════════════════════════════
// DRIVER MANAGEMENT ACTIONS
//
//   POST /api/admin/employees/drivers/{driver_id}/approve/
//   POST /api/admin/employees/drivers/{driver_id}/status/
//        { action: "approve" | "suspend" | "block" | "activate", reason }
//   POST /api/admin/employees/drivers/{driver_id}/documents/{document_id}/review/
//        { status: "approved" | "rejected", rejection_reason }
//
// Roles: SUPERVISOR, ADMIN, OPERATIONS, OWNER (document review also SUPPORT).
// The driver LIST and a driver's DOCUMENTS are reads → appDataApi.ts.
//
// ⚠️ Response shapes UNVERIFIED (typed from the Swagger report).
// ════════════════════════════════════════════════════════════════════════════

class DriverActionsApiError extends Error {
  status: number;
  endpoint: string;
  constructor(message: string, status: number, endpoint: string) {
    super(message);
    this.status = status;
    this.endpoint = endpoint;
    this.name = "DriverActionsApiError";
  }
}

// POST with an optional JSON body (approve sends none). Errors always
// surface as DriverActionsApiError so a driver-action failure is
// identifiable from its class.
async function driverRequest<T>(
  endpoint: string,
  accessToken: string,
  body?: Record<string, unknown>,
): Promise<T> {
  console.log(
    `${LOG_TAG} 🌐 POST →`,
    endpoint,
    body ? JSON.stringify(body, null, 2) : "(no body)",
  );

  const res = await fetch(`${BASE_URL}${endpoint}`, {
    method: "POST",
    headers: {
      Authorization: `Bearer ${accessToken}`,
      ...(body ? { "Content-Type": "application/json" } : {}),
    },
    body: body ? JSON.stringify(body) : undefined,
  });

  const rawText = await res.text();
  let data: any;
  try {
    data = rawText ? JSON.parse(rawText) : {};
  } catch {
    console.error(
      `${LOG_TAG} ❌ Non-JSON response body [POST ${endpoint}]:`,
      rawText.slice(0, 300),
    );
    throw new DriverActionsApiError(
      `Server returned a non-JSON response (HTTP ${res.status}) for ${endpoint}.`,
      res.status,
      endpoint,
    );
  }

  if (!res.ok) {
    console.error(
      `${LOG_TAG} ❌ Failed [POST ${endpoint}]:`,
      JSON.stringify(data, null, 2),
    );
    const message =
      data?.message ??
      data?.detail ??
      `Request failed (${res.status}) for ${endpoint}`;
    throw new DriverActionsApiError(message, res.status, endpoint);
  }

  return data as T;
}

// ── POST /api/admin/employees/drivers/{driver_id}/approve/ ──────────────────
export async function approveDriver(
  driverId: number | string,
  accessToken: string,
): Promise<ApproveDriverResponse> {
  const data = await driverRequest<ApproveDriverResponse>(
    `/api/admin/employees/drivers/${driverId}/approve/`,
    accessToken,
  );
  console.log(
    `${LOG_TAG} ✅ Driver approved [${driverId}] — ⚠️ UNVERIFIED SHAPE:`,
    JSON.stringify(data, null, 2),
  );
  return data;
}

// ── POST /api/admin/employees/drivers/{driver_id}/status/ ───────────────────
export async function setDriverStatus(
  driverId: number | string,
  payload: { action: DriverStatusAction; reason?: string },
  accessToken: string,
): Promise<DriverStatusResponse> {
  const body: Record<string, unknown> = { action: payload.action };
  if (payload.reason && payload.reason.trim())
    body.reason = payload.reason.trim();

  const data = await driverRequest<DriverStatusResponse>(
    `/api/admin/employees/drivers/${driverId}/status/`,
    accessToken,
    body,
  );
  console.log(
    `${LOG_TAG} ✅ Driver status '${payload.action}' [${driverId}] — ⚠️ UNVERIFIED SHAPE:`,
    JSON.stringify(data, null, 2),
  );
  return data;
}

// ── POST /api/admin/employees/drivers/{driver_id}/documents/{document_id}/review/
export async function reviewDriverDocument(
  driverId: number | string,
  documentId: number | string,
  payload: ReviewDocumentPayload,
  accessToken: string,
): Promise<ReviewDocumentResponse> {
  const data = await driverRequest<ReviewDocumentResponse>(
    `/api/admin/employees/drivers/${driverId}/documents/${documentId}/review/`,
    accessToken,
    {
      status: payload.status,
      // The report's examples always include the key, empty when approving.
      rejection_reason: (payload.rejection_reason ?? "").trim(),
    },
  );
  console.log(
    `${LOG_TAG} ✅ Document ${documentId} ${payload.status} [driver ${driverId}] — ⚠️ UNVERIFIED SHAPE:`,
    JSON.stringify(data, null, 2),
  );
  return data;
}

export { DriverActionsApiError };

// ════════════════════════════════════════════════════════════════════════════
// BUSINESS MANAGEMENT ACTIONS
//
//   PATCH /api/admin/employees/businesses/{business_id}/
//         { business_id, onboarding_complete } → { onboarding_complete }
//   POST  /api/admin/employees/businesses/{business_id}/status/
//         { business_id, action, reason }
//         actions: approve, suspend, activate, feature, unfeature, hide, unhide
//
// Commission (GET/POST …/commission/) is in the FINANCE section above —
// fetchBusinessCommission / updateBusinessCommission. The businesses LIST is
// a read → appDataApi.ts (fetchBusinessesPage).
//
// Both bodies repeat business_id (it's also in the path) because the
// endpoint spec lists it as required.
//
// ⚠️ The status response shape is UNVERIFIED.
// ════════════════════════════════════════════════════════════════════════════

class BusinessActionsApiError extends Error {
  status: number;
  endpoint: string;
  constructor(message: string, status: number, endpoint: string) {
    super(message);
    this.status = status;
    this.endpoint = endpoint;
    this.name = "BusinessActionsApiError";
  }
}

async function businessRequest<T>(
  method: "PATCH" | "POST",
  endpoint: string,
  accessToken: string,
  body: Record<string, unknown>,
): Promise<T> {
  console.log(
    `${LOG_TAG} 🌐 ${method} →`,
    endpoint,
    JSON.stringify(body, null, 2),
  );

  const res = await fetch(`${BASE_URL}${endpoint}`, {
    method,
    headers: {
      Authorization: `Bearer ${accessToken}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify(body),
  });

  const rawText = await res.text();
  let data: any;
  try {
    data = rawText ? JSON.parse(rawText) : {};
  } catch {
    console.error(
      `${LOG_TAG} ❌ Non-JSON response body [${method} ${endpoint}]:`,
      rawText.slice(0, 300),
    );
    throw new BusinessActionsApiError(
      `Server returned a non-JSON response (HTTP ${res.status}) for ${endpoint}.`,
      res.status,
      endpoint,
    );
  }

  if (!res.ok) {
    console.error(
      `${LOG_TAG} ❌ Failed [${method} ${endpoint}]:`,
      JSON.stringify(data, null, 2),
    );
    const message =
      data?.message ??
      data?.detail ??
      `Request failed (${res.status}) for ${endpoint}`;
    throw new BusinessActionsApiError(message, res.status, endpoint);
  }

  return data as T;
}

// ── PATCH /api/admin/employees/businesses/{business_id}/ ────────────────────
export async function setBusinessOnboarding(
  businessId: number | string,
  onboardingComplete: boolean,
  accessToken: string,
): Promise<BusinessOnboardingResponse> {
  const data = await businessRequest<BusinessOnboardingResponse>(
    "PATCH",
    `/api/admin/employees/businesses/${businessId}/`,
    accessToken,
    {
      business_id: Number(businessId),
      onboarding_complete: onboardingComplete,
    },
  );
  console.log(
    `${LOG_TAG} ✅ Onboarding set to ${onboardingComplete} [business ${businessId}]:`,
    JSON.stringify(data, null, 2),
  );
  return data;
}

// ── POST /api/admin/employees/businesses/{business_id}/status/ ──────────────
export async function setBusinessStatus(
  businessId: number | string,
  payload: { action: BusinessStatusAction; reason?: string },
  accessToken: string,
): Promise<BusinessStatusResponse> {
  const body: Record<string, unknown> = {
    business_id: Number(businessId),
    action: payload.action,
  };
  if (payload.reason && payload.reason.trim())
    body.reason = payload.reason.trim();

  const data = await businessRequest<BusinessStatusResponse>(
    "POST",
    `/api/admin/employees/businesses/${businessId}/status/`,
    accessToken,
    body,
  );
  console.log(
    `${LOG_TAG} ✅ Business status '${payload.action}' [business ${businessId}] — ⚠️ UNVERIFIED SHAPE:`,
    JSON.stringify(data, null, 2),
  );
  return data;
}

export { BusinessActionsApiError };

// ════════════════════════════════════════════════════════════════════════════
// SYSTEM SETTINGS
//
//   PATCH /api/admin/settings/    (ADMIN, SUPERVISOR, OWNER, OPERATIONS)
//
// Partial update — send ONLY the fields that changed; the rest are left
// alone server-side. (The read, GET /api/admin/settings/, is
// fetchAdminSettings in appDataApi.ts.)
//
// Response: { detail, updated: { ...the fields that were changed } }.
// ⚠️ Shape UNVERIFIED (typed from the Swagger report).
// ════════════════════════════════════════════════════════════════════════════

class SettingsActionsApiError extends Error {
  status: number;
  endpoint: string;
  constructor(message: string, status: number, endpoint: string) {
    super(message);
    this.status = status;
    this.endpoint = endpoint;
    this.name = "SettingsActionsApiError";
  }
}

export async function updateAdminSettings(
  patch: AdminSettingsPatch,
  accessToken: string,
): Promise<UpdateAdminSettingsResponse> {
  const endpoint = "/api/admin/settings/";

  // Defensive: never send `undefined` keys, and never send an empty patch.
  const body = Object.fromEntries(
    Object.entries(patch).filter(([, v]) => v !== undefined),
  );
  if (Object.keys(body).length === 0) {
    throw new SettingsActionsApiError("No changes to save.", 0, endpoint);
  }

  console.log(`${LOG_TAG} 🌐 PATCH →`, endpoint, JSON.stringify(body, null, 2));

  const res = await fetch(`${BASE_URL}${endpoint}`, {
    method: "PATCH",
    headers: {
      Authorization: `Bearer ${accessToken}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify(body),
  });

  const rawText = await res.text();
  let data: any;
  try {
    data = rawText ? JSON.parse(rawText) : {};
  } catch {
    console.error(
      `${LOG_TAG} ❌ Non-JSON response body [PATCH ${endpoint}]:`,
      rawText.slice(0, 300),
    );
    throw new SettingsActionsApiError(
      `Server returned a non-JSON response (HTTP ${res.status}) for ${endpoint}.`,
      res.status,
      endpoint,
    );
  }

  if (!res.ok) {
    console.error(
      `${LOG_TAG} ❌ Failed [PATCH ${endpoint}]:`,
      JSON.stringify(data, null, 2),
    );
    // DRF field-validation errors look like { "service_fee_percent": ["..."] }
    // rather than { detail } — surface those readably too.
    const fieldErrors =
      data && typeof data === "object" && !data.message && !data.detail
        ? Object.entries(data)
            .map(
              ([k, v]) => `${k}: ${Array.isArray(v) ? v.join(" ") : String(v)}`,
            )
            .join("\n")
        : "";
    const message =
      data?.message ??
      data?.detail ??
      (fieldErrors || `Request failed (${res.status}) for ${endpoint}`);
    throw new SettingsActionsApiError(message, res.status, endpoint);
  }

  console.log(
    `${LOG_TAG} ✅ Settings updated — ⚠️ UNVERIFIED SHAPE:`,
    JSON.stringify(data, null, 2),
  );
  return data as UpdateAdminSettingsResponse;
}

export { SettingsActionsApiError };

// ════════════════════════════════════════════════════════════════════════════
// PUSH NOTIFICATIONS
//
//   POST /api/admin/notifications/send/
//
// One endpoint for bulk (audience / audiences) and individual (user_id /
// user_ids) sends. The body is built and validated by buildSendBody() in
// utils/notifications.ts — this function just posts it.
//
// ⚠️ There's NO idempotency key, so a double-submit sends twice. The send
// screen asks for confirmation first and disables the button while the
// request is in flight.
// ⚠️ Response shape not documented — returned as-is and logged.
// ════════════════════════════════════════════════════════════════════════════

class NotificationsActionsApiError extends Error {
  status: number;
  endpoint: string;
  constructor(message: string, status: number, endpoint: string) {
    super(message);
    this.status = status;
    this.endpoint = endpoint;
    this.name = "NotificationsActionsApiError";
  }
}

export async function sendNotification(
  body: SendNotificationBody,
  accessToken: string,
): Promise<SendNotificationResponse> {
  const endpoint = "/api/admin/notifications/send/";
  console.log(`${LOG_TAG} 🌐 POST →`, endpoint, JSON.stringify(body, null, 2));

  const res = await fetch(`${BASE_URL}${endpoint}`, {
    method: "POST",
    headers: {
      Authorization: `Bearer ${accessToken}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify(body),
  });

  const rawText = await res.text();
  let data: any;
  try {
    data = rawText ? JSON.parse(rawText) : {};
  } catch {
    console.error(
      `${LOG_TAG} ❌ Non-JSON response body [POST ${endpoint}]:`,
      rawText.slice(0, 300),
    );
    throw new NotificationsActionsApiError(
      `Server returned a non-JSON response (HTTP ${res.status}) for ${endpoint}.`,
      res.status,
      endpoint,
    );
  }

  if (!res.ok) {
    console.error(
      `${LOG_TAG} ❌ Failed [POST ${endpoint}]:`,
      JSON.stringify(data, null, 2),
    );
    // DRF field-validation errors are { "title": ["..."] }, not { detail } —
    // render those readably too.
    const fieldErrors =
      data && typeof data === "object" && !data.message && !data.detail
        ? Object.entries(data)
            .map(
              ([k, v]) => `${k}: ${Array.isArray(v) ? v.join(" ") : String(v)}`,
            )
            .join("\n")
        : "";
    const message =
      data?.message ??
      data?.detail ??
      (fieldErrors || `Request failed (${res.status}) for ${endpoint}`);
    throw new NotificationsActionsApiError(message, res.status, endpoint);
  }

  console.log(
    `${LOG_TAG} ✅ Notification sent — response shape UNDOCUMENTED:`,
    JSON.stringify(data, null, 2),
  );
  return data as SendNotificationResponse;
}

// ── POST /api/admin/notifications/register-device/ ──────────────────────────
// Registers this device's FCM token so the backend can push to it.
// Body: { token, platform }. Response shape not documented — logged as-is.
export type DevicePlatform = "android" | "ios";

export async function registerDevice(
  payload: { token: string; platform: DevicePlatform },
  accessToken: string,
): Promise<void> {
  const endpoint = "/api/admin/notifications/register-device/";
  // Token is truncated in the log on purpose.
  console.log(
    `${LOG_TAG} 🌐 POST →`,
    endpoint,
    JSON.stringify({ ...payload, token: `${payload.token.slice(0, 12)}…` }),
  );

  const res = await fetch(`${BASE_URL}${endpoint}`, {
    method: "POST",
    headers: {
      Authorization: `Bearer ${accessToken}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify(payload),
  });

  const rawText = await res.text();
  let data: any;
  try {
    data = rawText ? JSON.parse(rawText) : {};
  } catch {
    console.error(
      `${LOG_TAG} ❌ Non-JSON response body [POST ${endpoint}]:`,
      rawText.slice(0, 300),
    );
    throw new NotificationsActionsApiError(
      `Server returned a non-JSON response (HTTP ${res.status}) for ${endpoint}.`,
      res.status,
      endpoint,
    );
  }

  if (!res.ok) {
    console.error(
      `${LOG_TAG} ❌ Failed [POST ${endpoint}]:`,
      JSON.stringify(data, null, 2),
    );
    const message =
      data?.message ??
      data?.detail ??
      `Request failed (${res.status}) for ${endpoint}`;
    throw new NotificationsActionsApiError(message, res.status, endpoint);
  }

  console.log(`${LOG_TAG} ✅ Device registered for push notifications`);
}

// ── POST /api/admin/notifications/unregister-device/ ────────────────────────
// Stops pushes to this device for the signed-in admin. Body: { token, platform }.
export async function unregisterDevice(
  payload: { token: string; platform: DevicePlatform },
  accessToken: string,
): Promise<void> {
  const endpoint = "/api/admin/notifications/unregister-device/";
  console.log(
    `${LOG_TAG} 🌐 POST →`,
    endpoint,
    JSON.stringify({ ...payload, token: `${payload.token.slice(0, 12)}…` }),
  );

  const res = await fetch(`${BASE_URL}${endpoint}`, {
    method: "POST",
    headers: {
      Authorization: `Bearer ${accessToken}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify(payload),
  });

  const rawText = await res.text();
  let data: any;
  try {
    data = rawText ? JSON.parse(rawText) : {};
  } catch {
    console.error(
      `${LOG_TAG} ❌ Non-JSON response body [POST ${endpoint}]:`,
      rawText.slice(0, 300),
    );
    throw new NotificationsActionsApiError(
      `Server returned a non-JSON response (HTTP ${res.status}) for ${endpoint}.`,
      res.status,
      endpoint,
    );
  }

  if (!res.ok) {
    console.error(
      `${LOG_TAG} ❌ Failed [POST ${endpoint}]:`,
      JSON.stringify(data, null, 2),
    );
    const message =
      data?.message ??
      data?.detail ??
      `Request failed (${res.status}) for ${endpoint}`;
    throw new NotificationsActionsApiError(message, res.status, endpoint);
  }

  console.log(`${LOG_TAG} ✅ Device unregistered from push notifications`);
}

export { NotificationsActionsApiError };

// ════════════════════════════════════════════════════════════════════════════
// ENFORCEMENT ACTIONS (Users hub → 05)
//
//   POST /api/admin/penalties/                      issue a penalty strike
//   POST /api/admin/penalties/{penalty_id}/void/    void an active penalty
//   POST /api/admin/suspensions/                    profile / account / business
//   POST /api/admin/suspensions/{suspension_id}/lift/
//   POST /api/admin/identity-bans/                  ban linked accounts + denylist identifiers
//   POST /api/admin/identity-bans/{cluster_id}/lift/ lifts the cluster, its IdentityBans
//                                                    and ALL linked suspensions
//   POST /api/admin/appeals/{appeal_id}/review/     approve / reject
//
// The lists are reads → appDataApi.ts. Penalty issue auto-triggers a
// temporary / permanent suspension at 3 / 6 ACTIVE points on the server, so
// callers should refresh suspensions after issuing or voiding a penalty.
//
// ⚠️ UNVERIFIED: the void / lift endpoints are sent with NO body (the id is
// in the path), and the appeal-review body — `{ action, void_penalties?,
// note? }` — is a guess modelled on the other admin action endpoints
// (`action: "approve" | "reject"`). Only the penalty / suspension /
// identity-ban CREATE bodies are confirmed. A wrong appeal body comes back as
// a 400 whose field errors are shown verbatim in the UI (see
// enforcementErrorMessage), so the right field names are one tap away.
// ════════════════════════════════════════════════════════════════════════════

class EnforcementActionsApiError extends Error {
  status: number;
  endpoint: string;
  constructor(message: string, status: number, endpoint: string) {
    super(message);
    this.status = status;
    this.endpoint = endpoint;
    this.name = "EnforcementActionsApiError";
  }
}

/** DRF validation errors look like { field: ["msg"] } with no `detail` —
 *  flatten them so the admin sees WHICH field was rejected. */
function enforcementErrorMessage(
  data: any,
  status: number,
  endpoint: string,
): string {
  if (typeof data?.message === "string" && data.message) return data.message;
  if (typeof data?.detail === "string" && data.detail) return data.detail;
  if (data && typeof data === "object" && !Array.isArray(data)) {
    const lines = Object.entries(data).map(([key, value]) => {
      const text = Array.isArray(value)
        ? value.map((v) => (typeof v === "string" ? v : JSON.stringify(v))).join(", ")
        : typeof value === "string"
          ? value
          : JSON.stringify(value);
      return `${key}: ${text}`;
    });
    if (lines.length) return lines.join("\n");
  }
  return `Request failed (${status}) for ${endpoint}`;
}

// POST with an optional JSON body. `logBody` is what gets printed for the
// request — callers pass a redacted summary for anything carrying identifiers
// (identity bans: BVNs, NINs, bank accounts …), never the raw body.
async function enforcementRequest<T>(
  endpoint: string,
  accessToken: string,
  body?: Record<string, unknown>,
  logBody?: unknown,
): Promise<T> {
  console.log(
    `${LOG_TAG} 🌐 POST →`,
    endpoint,
    body ? JSON.stringify(logBody ?? body, null, 2) : "(no body)",
  );

  const res = await fetch(`${BASE_URL}${endpoint}`, {
    method: "POST",
    headers: {
      Authorization: `Bearer ${accessToken}`,
      ...(body ? { "Content-Type": "application/json" } : {}),
    },
    body: body ? JSON.stringify(body) : undefined,
  });

  const rawText = await res.text();
  let data: any;
  try {
    data = rawText ? JSON.parse(rawText) : {};
  } catch {
    console.error(
      `${LOG_TAG} ❌ Non-JSON response body [POST ${endpoint}]:`,
      rawText.slice(0, 300),
    );
    throw new EnforcementActionsApiError(
      `Server returned a non-JSON response (HTTP ${res.status}) for ${endpoint}.`,
      res.status,
      endpoint,
    );
  }

  if (!res.ok) {
    console.error(
      `${LOG_TAG} ❌ Failed [POST ${endpoint}]:`,
      JSON.stringify(data, null, 2),
    );
    throw new EnforcementActionsApiError(
      enforcementErrorMessage(data, res.status, endpoint),
      res.status,
      endpoint,
    );
  }

  return data as T;
}

/** Drops undefined / empty-string / empty-array fields so optional inputs the
 *  admin left blank aren't sent as junk the backend might reject. */
function compact(obj: Record<string, unknown>): Record<string, unknown> {
  const out: Record<string, unknown> = {};
  Object.entries(obj).forEach(([k, v]) => {
    if (v === undefined || v === null || v === "") return;
    if (Array.isArray(v) && v.length === 0) return;
    out[k] = v;
  });
  return out;
}

// ── POST /api/admin/penalties/ ──────────────────────────────────────────────
export async function issuePenalty(
  payload: IssuePenaltyPayload,
  accessToken: string,
): Promise<EnforcementActionResponse> {
  const data = await enforcementRequest<EnforcementActionResponse>(
    "/api/admin/penalties/",
    accessToken,
    compact({ ...payload }),
  );
  console.log(
    `${LOG_TAG} ✅ Penalty issued — ⚠️ UNVERIFIED SHAPE:`,
    JSON.stringify(data, null, 2),
  );
  return data;
}

// ── POST /api/admin/penalties/{penalty_id}/void/ ────────────────────────────
export async function voidPenalty(
  penaltyId: number | string,
  accessToken: string,
): Promise<EnforcementActionResponse> {
  const data = await enforcementRequest<EnforcementActionResponse>(
    `/api/admin/penalties/${penaltyId}/void/`,
    accessToken,
  );
  console.log(
    `${LOG_TAG} ✅ Penalty voided [${penaltyId}] — ⚠️ UNVERIFIED SHAPE:`,
    JSON.stringify(data, null, 2),
  );
  return data;
}

// ── POST /api/admin/suspensions/ ────────────────────────────────────────────
export async function issueSuspension(
  payload: IssueSuspensionPayload,
  accessToken: string,
): Promise<EnforcementActionResponse> {
  // `role` is "" for account / business scope in the Swagger example, and
  // `revoke_tokens: false` must still be sent — so only the optional fields
  // are compacted, not the whole body.
  const body: Record<string, unknown> = {
    scope: payload.scope,
    level: payload.level,
    role: payload.role ?? "",
    reason: payload.reason,
    revoke_tokens: payload.revoke_tokens,
    ...compact({
      user_id: payload.user_id,
      business_id: payload.business_id,
      restrictions: payload.restrictions,
      duration_days: payload.duration_days,
      expires_at: payload.expires_at,
    }),
  };
  const data = await enforcementRequest<EnforcementActionResponse>(
    "/api/admin/suspensions/",
    accessToken,
    body,
  );
  console.log(
    `${LOG_TAG} ✅ Suspension issued — ⚠️ UNVERIFIED SHAPE:`,
    JSON.stringify(data, null, 2),
  );
  return data;
}

// ── POST /api/admin/suspensions/{suspension_id}/lift/ ───────────────────────
export async function liftSuspension(
  suspensionId: number | string,
  accessToken: string,
): Promise<EnforcementActionResponse> {
  const data = await enforcementRequest<EnforcementActionResponse>(
    `/api/admin/suspensions/${suspensionId}/lift/`,
    accessToken,
  );
  console.log(
    `${LOG_TAG} ✅ Suspension lifted [${suspensionId}] — ⚠️ UNVERIFIED SHAPE:`,
    JSON.stringify(data, null, 2),
  );
  return data;
}

// ── POST /api/admin/identity-bans/ ──────────────────────────────────────────
// Logs COUNTS only — the body is full of PII (phones, emails, BVNs, NINs,
// bank accounts, device ids) and the response may echo it back.
export async function issueIdentityBan(
  payload: IssueIdentityBanPayload,
  accessToken: string,
): Promise<EnforcementActionResponse> {
  const body: Record<string, unknown> = {
    reason: payload.reason,
    level: payload.level,
    user_ids: payload.user_ids,
    phones: payload.phones,
    emails: payload.emails,
    bvns: payload.bvns,
    nins: payload.nins,
    bank_accounts: payload.bank_accounts,
    device_ids: payload.device_ids,
    revoke_tokens: payload.revoke_tokens,
    ...compact({ expires_at: payload.expires_at }),
  };
  const summary = {
    level: payload.level,
    revoke_tokens: payload.revoke_tokens,
    expires_at: payload.expires_at ?? null,
    counts: {
      user_ids: payload.user_ids.length,
      phones: payload.phones.length,
      emails: payload.emails.length,
      bvns: payload.bvns.length,
      nins: payload.nins.length,
      bank_accounts: payload.bank_accounts.length,
      device_ids: payload.device_ids.length,
    },
  };
  const data = await enforcementRequest<EnforcementActionResponse>(
    "/api/admin/identity-bans/",
    accessToken,
    body,
    summary,
  );
  console.log(
    `${LOG_TAG} ✅ Identity ban issued — response keys (values redacted):`,
    Object.keys(data ?? {}),
  );
  return data;
}

// ── POST /api/admin/identity-bans/{cluster_id}/lift/ ────────────────────────
export async function liftIdentityBan(
  clusterId: number | string,
  accessToken: string,
): Promise<EnforcementActionResponse> {
  const data = await enforcementRequest<EnforcementActionResponse>(
    `/api/admin/identity-bans/${clusterId}/lift/`,
    accessToken,
  );
  console.log(
    `${LOG_TAG} ✅ Ban cluster lifted [${clusterId}] — response keys:`,
    Object.keys(data ?? {}),
  );
  return data;
}

// ── POST /api/admin/appeals/{appeal_id}/review/ ─────────────────────────────
export async function reviewAppeal(
  appealId: number | string,
  payload: ReviewAppealPayload,
  accessToken: string,
): Promise<EnforcementActionResponse> {
  // ⚠️ UNVERIFIED body — see the header. Change the field names HERE only.
  const body = compact({
    action: payload.decision,
    note: payload.note?.trim(),
  });
  if (payload.void_penalties) body.void_penalties = true;

  const data = await enforcementRequest<EnforcementActionResponse>(
    `/api/admin/appeals/${appealId}/review/`,
    accessToken,
    body,
  );
  console.log(
    `${LOG_TAG} ✅ Appeal ${appealId} reviewed (${payload.decision}) — ⚠️ UNVERIFIED SHAPE:`,
    JSON.stringify(data, null, 2),
  );
  return data;
}

export { EnforcementActionsApiError };
