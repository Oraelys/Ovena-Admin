/**
 * types/finance.ts
 *
 * Types for the admin finance screen. Kept in their own file because
 * types/appData.ts wasn't available when this was written — feel free to
 * move them into appData.ts alongside the other admin types.
 *
 * ⚠️ ALL SHAPES BELOW ARE UNVERIFIED — they come from the Swagger report
 * ("Admin API: Newly Introduced Endpoints"), not from captured live
 * responses. Money fields are strings ("485000.00"), not numbers.
 * The console logs in appDataApi.ts / actionsApi.ts are left active so you
 * can compare the real payload against these.
 */

// ── GET /api/admin/finance/dashboard/ ───────────────────────────────────────
// Roles: FINANCE, OPERATIONS, SUPERVISOR, ADMIN, OWNER, MANAGER
export interface FinanceDashboard {
  revenue: {
    today_ngn: string;
    weekly_ngn: string;
    monthly_ngn: string;
  };
  payouts: {
    pending_count: number;
    pending_amount_ngn: string;
    completed_count: number;
    completed_amount_ngn: string;
  };
  platform_earnings: {
    total_platform_credit_ngn: string;
  };
}

// ── POST /api/admin/users/{user_id}/credit-wallet/ ──────────────────────────
// Roles: FINANCE, ADMIN, OWNER
export interface CreditWalletPayload {
  amount_ngn: string; // decimal string, e.g. "2500.00"
  reason: string;
  notes?: string;
}

export interface CreditWalletResponse {
  detail: string;
  user_id: number;
  amount_ngn: string;
  balance_after_ngn: string;
  ledger_entry_id: string; // UUID
}

// ── GET/POST /api/admin/employees/businesses/{business_id}/commission/ ─────
// GET: any admin. POST: FINANCE, ADMIN, OWNER, OPERATIONS
export interface BusinessCommission {
  business_id: number;
  business_name: string;
  /** A NUMBER on the real GET response (10); older docs showed a string ("12.50"). */
  commission_rate: number | string;
  is_custom: boolean;
}

/** The real POST response is just { commission_rate } (and the sample value
 *  looked like a placeholder) — so callers should re-GET the commission
 *  after saving instead of trusting this. */
export interface UpdateCommissionResponse {
  detail?: string;
  business_id?: number;
  commission_rate: string | number;
}

// ── Payment gateways (multi-gateway: Paystack + Korapay) ────────────────────
//
//   GET   /api/admin/payments/gateways/   OWNER, ADMIN, SUPERVISOR, OPERATIONS
//   PATCH /api/admin/payments/gateways/   OWNER, ADMIN only
//
// Shapes come from the backend's change notes (a worked example, not a live
// capture) — keep an eye on the Metro "🏦" log the first time it's called.

/** "paystack" | "korapay" today; left open for the next gateway. */
export type PaymentProvider = string;

export interface GatewayCapabilities {
  checkout: boolean;
  payouts: boolean;
  /** Korapay can't do subscriptions or saved cards (yet). */
  subscriptions: boolean;
  saved_cards: boolean;
}

export interface PaymentGateway {
  provider: PaymentProvider;
  /** Both keys are set on the server. An unconfigured gateway can't be switched to. */
  configured: boolean;
  /** "live" | "test" — what the gateway is currently running in. */
  mode: string;
  capabilities: GatewayCapabilities;
  secret_key_mode: string;
  public_key_mode: string;
  /** The secret and public key are from different modes. */
  mode_mismatch: boolean;
  /** Already masked by the server, e.g. "sk_live_****1234". */
  secret_key_preview: string;
  public_key_preview: string;
  /** Can be a path ("/api/webhooks/korapay/") rather than a full URL. */
  webhook_url: string;
  callback_url: string;
}

export interface ActiveRouting {
  /** Which gateway takes new customer payments. */
  default_checkout_provider: PaymentProvider;
  /** Which gateway sends withdrawals / payouts. */
  payout_provider: PaymentProvider;
  /** Read-only here — the PATCH can't change it. */
  subscriptions_provider: PaymentProvider;
}

export interface PaymentGatewayConfig {
  active_routing: ActiveRouting;
  gateways: Record<string, PaymentGateway>;
  /** Plain-English problems, e.g. "Mode mismatch between checkout (…) and payouts (…)". */
  warnings: string[];
}

/** PATCH body — send one or both; at least one is required. */
export interface UpdateRoutingPayload {
  checkout_provider?: PaymentProvider;
  payout_provider?: PaymentProvider;
}

export interface UpdateRoutingResponse {
  detail: string;
  updated: {
    default_checkout_provider?: PaymentProvider;
    payout_provider?: PaymentProvider;
  };
  /** The full config after the change. The backend's own example shows it
   *  empty, so callers re-fetch when `config.gateways` has no entries. */
  config?: Partial<PaymentGatewayConfig>;
}

// ── GET /api/admin/banks/sync/ ──────────────────────────────────────────────
export interface BankSyncResponse {
  /** "Successfully synced banks." */
  detail?: string;
}

