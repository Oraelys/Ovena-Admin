/**
 * types/dashboardStats.ts
 *
 * Shape of the ENHANCED GET /api/admin/dashboard/stats/ response (per the
 * Swagger report). Standalone because types/appData.ts wasn't available —
 * its existing `DashboardStats` (used by the bootstrap in appDataApi.ts)
 * should be widened to match, or replaced by this.
 *
 * ⚠️ UNVERIFIED — typed from Swagger, not a live response. `realtime` and
 * `today` are the NEW sections and are marked optional on purpose: the
 * finance endpoint from the same refactor returned 404 on production, so
 * the deployed backend may still return the old shape. The home screen
 * hides any section that's missing instead of crashing.
 *
 * Money is returned as decimal strings ("485000.00"), not numbers.
 */

export interface AdminDashboardStats {
  users: {
    total: number;
    active: number;
    inactive: number;
  };
  employees: {
    drivers: number;
    businesses: number;
  };
  /** NEW — live rider / restaurant counts. */
  realtime?: {
    active_riders: number;
    busy_riders: number;
    available_riders: number;
    online_restaurants: number;
  };
  /** NEW — today's order + revenue totals. */
  today?: {
    total_orders: number;
    completed_orders: number;
    total_revenue_ngn: string;
    delivery_fees_earned_ngn: string;
    restaurant_commissions_earned_ngn: string;
  };
  withdrawals: {
    pending_or_processing_count: number;
    pending_or_processing_amount_kobo?: number;
    pending_or_processing_amount_ngn?: string;
  };
  drivers: {
    pending_onboarding_submissions: number;
    pending_documents: number;
  };
  referrals: {
    eligible_users_for_payout: number;
  };
}