export type AnalyticsPeriod = "daily" | "1w" | "1m" | "6m" | "1y" | "custom";

export interface AnalyticsRange {
  period: AnalyticsPeriod;
  /** YYYY-MM-DD, only used when period === 'custom' */
  start?: string;
  end?: string;
}

export interface AnalyticsPeriodInfo {
  label: string;
  start: string | null;
  end: string;
  granularity?: string;
}

export interface AnalyticsPage<T> {
  count: number;
  next: string | null;
  previous: string | null;
  results: T[];
  period?: AnalyticsPeriodInfo;
  sort_by?: string;
}

export interface MostOrderedFood {
  menu_item_id: number;
  name: string;
  business_id: number;
  business_name: string;
  category_name: string;
  image: string | null;
  unit_price_ngn: number;
  total_quantity_ordered: number;
  order_count: number;
  total_revenue_ngn: number;
}

export interface OperationalHealth {
  period: AnalyticsPeriodInfo;
  average_delivery_time_minutes: number;
  average_delivery_time_seconds: number;
  delivery_time_sample_size: number;
  average_fulfillment_time_minutes: number;
  average_fulfillment_time_seconds: number;
  fulfillment_time_sample_size: number;
  delivered_orders_count: number;
  cancelled_orders_count: number;
  failed_orders_count: number;
  pending_orders_count: number;
  in_progress_orders_count: number;
}

export interface SalesOrdersSummary {
  total_orders: number;
  delivered_orders: number;
  cancelled_orders: number;
  failed_orders: number;
  pending_orders: number;
  gross_revenue_ngn: number;
  delivered_revenue_ngn: number;
  items_subtotal_ngn: number;
  discount_total_ngn: number;
  delivery_fees_ngn: number;
  platform_commission_ngn: number;
  average_order_value_ngn: number;
  completed_sales_ngn: number;
  refunded_sales_ngn: number;
}

export interface SalesBreakdownRow {
  period_start: string;
  orders_count: number;
  delivered_count: number;
  cancelled_count: number;
  gross_revenue_ngn: number;
  delivery_fees_ngn: number;
  discount_total_ngn: number;
}

export interface SalesOrdersResponse {
  period: AnalyticsPeriodInfo;
  summary: SalesOrdersSummary;
  breakdown: SalesBreakdownRow[];
}

export interface SalesStatementRow {
  id: number;
  order_number: number;
  status: string;
  created_at: string;
  delivered_at: string | null;
  business_id: number;
  business_name: string;
  branch_id: number;
  branch_name: string;
  customer_id: number;
  customer_name: string;
  driver_id: number | null;
  driver_name: string | null;
  subtotal: string;
  discount_total: string;
  items_total: string;
  delivery_price: string;
  grand_total: string;
  sale_reference: string | null;
  sale_status: string | null;
}

export interface TopBusiness {
  business_id: number;
  business_name: string;
  business_type: string;
  branches_count: number;
  total_orders: number;
  total_revenue_ngn: number;
  items_revenue_ngn: number;
  platform_commission_ngn: number;
  avg_rating: number;
  rating_count: number;
  rank: number;
}

export interface TopCustomer {
  customer_id: number;
  user_id: number;
  name: string;
  email: string | null;
  phone_number: string | null;
  total_orders: number;
  total_spent_ngn: number;
  average_order_value_ngn: number;
  last_order_at: string | null;
  rank: number;
}

// ⚠️ UNVERIFIED — the sample for this endpoint was an empty list. Field
// names are guesses; the row component reads several likely alternatives.
export interface TopRider {
  rank?: number;
  rider_id?: number;
  driver_id?: number;
  name?: string;
  total_deliveries?: number;
  total_earnings_ngn?: number;
  avg_rating?: number;
  [key: string]: unknown;
}

// Structurally compatible with DonutSegment / TimePoint in data/analyticsData.
export interface ChartSegment {
  key: string;
  label: string;
  value: number;
  percent: number;
  color: string;
}

export interface ChartPoint {
  key: string;
  label: string;
  total: number;
  segments: ChartSegment[];
}

// ── Marketing ───────────────────────────────────────────────────────────────
export interface CampaignPerformance {
  coupon_id: number;
  code: string;
  description: string;
  coupon_type: string;
  scope: string;
  business_id: number | null;
  business_name: string | null;
  is_reward: boolean;
  status: string; // active | inactive | expired
  reach: number;
  conversions: number;
  conversion_rate_percent: number;
  revenue_ngn: number;
  discount_given_ngn: number;
  valid_from: string;
  valid_until: string;
}

export interface CampaignSummary {
  total_campaigns: number;
  active_campaigns: number;
  total_reach: number;
  total_conversions: number;
  overall_conversion_rate_percent: number;
  total_revenue_ngn: number;
  total_discount_given_ngn: number;
}

export interface CouponUsage {
  coupon_id: number;
  code: string;
  coupon_type: string;
  scope: string;
  business_id: number | null;
  business_name: string | null;
  is_reward: boolean;
  status: string;
  uses_count: number;
  max_uses: number;
  remaining_uses: number;
  usage_rate_percent: number;
  is_active: boolean;
  valid_from: string;
  valid_until: string;
}

export interface ReferralLeader {
  user_id: number;
  name: string;
  email: string | null;
  phone_number: string | null;
  referrer_role: string;
  total_referrals: number;
  converted_referrals: number;
  unpaid_conversions: number;
  flagged_referrals: number;
  conversion_rate_percent: number;
  total_payouts_ngn: number;
  rank: number;
}