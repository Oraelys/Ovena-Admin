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