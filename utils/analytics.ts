/**
 * utils/analytics.ts — formatters, period options, and the adapter that
 * turns GET /analytics/sales-orders/ into points for the donut + timeline.
 */

import {
  AnalyticsPeriod,
  AnalyticsRange,
  ChartPoint,
  ChartSegment,
  SalesOrdersResponse,
} from "@/types/analytics";

export const PERIOD_CHOICES: { key: AnalyticsPeriod; label: string }[] = [
  { key: "daily", label: "Today" },
  { key: "1w", label: "Last 7 days" },
  { key: "1m", label: "Last 30 days" },
  { key: "6m", label: "Last 6 months" },
  { key: "1y", label: "Last year" },
];

const MONTHS = [
  "Jan",
  "Feb",
  "Mar",
  "Apr",
  "May",
  "Jun",
  "Jul",
  "Aug",
  "Sep",
  "Oct",
  "Nov",
  "Dec",
];

// ── Dates ───────────────────────────────────────────────────────────────────
const pad = (n: number) => String(n).padStart(2, "0");

/** Local-date key — never toISOString(), which shifts the day across time zones. */
export const toDayKey = (d: Date) =>
  `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;

export function parseDayKey(key: string): Date {
  const [y, m, d] = key.split("-").map(Number);
  return new Date(y, m - 1, d);
}

export function dayLabel(key: string): string {
  const [, m, d] = key.split("-").map(Number);
  return `${MONTHS[m - 1]} ${d}`;
}

export function shortDateTime(iso?: string | null): string {
  if (!iso) return "—";
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "—";
  const h = d.getHours();
  return `${MONTHS[d.getMonth()]} ${d.getDate()}, ${h % 12 || 12}:${pad(d.getMinutes())} ${h >= 12 ? "PM" : "AM"}`;
}

export const rangeKey = (r: AnalyticsRange) =>
  `${r.period}|${r.start ?? ""}|${r.end ?? ""}`;

export function rangeLabel(r: AnalyticsRange): string {
  if (r.period === "custom" && r.start && r.end) {
    return r.start === r.end
      ? dayLabel(r.start)
      : `${dayLabel(r.start)} – ${dayLabel(r.end)}`;
  }
  return PERIOD_CHOICES.find((p) => p.key === r.period)?.label ?? "";
}

// ── Numbers ─────────────────────────────────────────────────────────────────
const toNum = (v: unknown): number =>
  typeof v === "string" ? parseFloat(v) : typeof v === "number" ? v : NaN;

export function naira(v: unknown): string {
  const n = toNum(v);
  return Number.isFinite(n) ? `₦${Math.round(n).toLocaleString()}` : "—";
}

export function compactNaira(n: number): string {
  if (n >= 1_000_000) return `₦${(n / 1_000_000).toFixed(1)}M`;
  if (n >= 1_000) return `₦${(n / 1_000).toFixed(1)}K`;
  return `₦${Math.round(n)}`;
}

export function formatDuration(seconds?: number | null): string {
  if (!seconds || seconds <= 0) return "—";
  const total = Math.round(seconds);
  const h = Math.floor(total / 3600);
  const m = Math.floor((total % 3600) / 60);
  const s = total % 60;
  if (h > 0) return `${h}h ${m}m`;
  if (m > 0) return `${m}m ${s}s`;
  return `${s}s`;
}

// ── Chart adapter ───────────────────────────────────────────────────────────
const COLORS = {
  delivered: "#22c55e",
  pending: "#f56e0f",
  cancelled: "#ef4444",
  failed: "#8b5cf6",
  revenue: "#f56e0f",
  fees: "#38bdf8",
  discounts: "#a78bfa",
};

function makeSegments(
  defs: { key: string; label: string; value: number; color: string }[],
): ChartSegment[] {
  const total = defs.reduce((s, d) => s + Math.max(0, d.value), 0);
  if (total <= 0) return [];
  return defs
    .filter((d) => d.value > 0)
    .map((d) => ({
      key: d.key,
      label: d.label,
      value: d.value,
      color: d.color,
      percent: Math.round((d.value / total) * 1000) / 10,
    }));
}

function bucketLabel(periodStart: string, granularity?: string): string {
  if (granularity === "hour") return periodStart.slice(11, 16);
  const day = periodStart.slice(0, 10);
  if (granularity === "month") {
    const [y, m] = day.split("-").map(Number);
    return `${MONTHS[m - 1]} ${y}`;
  }
  return dayLabel(day);
}

/**
 * First point ("ALL") = the whole period; then one point per bucket that has
 * data (the API only returns non-empty buckets).
 *
 * sales  → Revenue / Delivery fees / Discounts. "ALL" revenue uses
 *          summary.completed_sales_ngn — summary.gross_revenue_ngn looked ~6×
 *          inflated in the sample (see notes), buckets use gross_revenue_ngn.
 * orders → Delivered / Pending / Cancelled / Failed.
 */
export function buildChartPoints(
  data: SalesOrdersResponse,
  dataset: "sales" | "orders",
): ChartPoint[] {
  const s = data.summary;
  const gran = data.period?.granularity;

  const all: ChartPoint =
    dataset === "sales"
      ? {
          key: "all",
          label: "ALL",
          total: s.completed_sales_ngn,
          segments: makeSegments([
            {
              key: "revenue",
              label: "Revenue",
              value: s.completed_sales_ngn,
              color: COLORS.revenue,
            },
            {
              key: "fees",
              label: "Delivery fees",
              value: s.delivery_fees_ngn,
              color: COLORS.fees,
            },
            {
              key: "discounts",
              label: "Discounts",
              value: s.discount_total_ngn,
              color: COLORS.discounts,
            },
          ]),
        }
      : {
          key: "all",
          label: "ALL",
          total: s.total_orders,
          segments: makeSegments([
            {
              key: "delivered",
              label: "Delivered",
              value: s.delivered_orders,
              color: COLORS.delivered,
            },
            {
              key: "pending",
              label: "Pending",
              value: s.pending_orders,
              color: COLORS.pending,
            },
            {
              key: "cancelled",
              label: "Cancelled",
              value: s.cancelled_orders,
              color: COLORS.cancelled,
            },
            {
              key: "failed",
              label: "Failed",
              value: s.failed_orders,
              color: COLORS.failed,
            },
          ]),
        };

  const buckets: ChartPoint[] = [...(data.breakdown ?? [])]
    .sort((a, b) => a.period_start.localeCompare(b.period_start))
    .map((b) => {
      const key = b.period_start;
      const label = bucketLabel(b.period_start, gran);
      if (dataset === "sales") {
        return {
          key,
          label,
          total: b.gross_revenue_ngn,
          segments: makeSegments([
            {
              key: "revenue",
              label: "Revenue",
              value: b.gross_revenue_ngn,
              color: COLORS.revenue,
            },
            {
              key: "fees",
              label: "Delivery fees",
              value: b.delivery_fees_ngn,
              color: COLORS.fees,
            },
            {
              key: "discounts",
              label: "Discounts",
              value: b.discount_total_ngn,
              color: COLORS.discounts,
            },
          ]),
        };
      }
      const other = Math.max(
        0,
        b.orders_count - b.delivered_count - b.cancelled_count,
      );
      return {
        key,
        label,
        total: b.orders_count,
        segments: makeSegments([
          {
            key: "delivered",
            label: "Delivered",
            value: b.delivered_count,
            color: COLORS.delivered,
          },
          {
            key: "pending",
            label: "Pending",
            value: other,
            color: COLORS.pending,
          },
          {
            key: "cancelled",
            label: "Cancelled",
            value: b.cancelled_count,
            color: COLORS.cancelled,
          },
        ]),
      };
    });

  return [all, ...buckets];
}

export function couponTypeLabel(t?: string | null): string {
  if (!t) return '';
  if (t === 'itemdiscount') return 'Item discount';
  if (t === 'delivery') return 'Delivery';
  return t.replace(/_/g, ' ');
}

export function pct(v: unknown): string {
  const n = typeof v === 'string' ? parseFloat(v) : typeof v === 'number' ? v : NaN;
  return Number.isFinite(n) ? `${Math.round(n * 10) / 10}%` : '—';
}

export function validityLabel(from?: string | null, to?: string | null): string {
  if (!from && !to) return '';
  const f = from ? dayLabel(from.slice(0, 10)) : '…';
  const t = to ? dayLabel(to.slice(0, 10)) : '…';
  return `${f} → ${t}`;
}