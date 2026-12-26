import { Ionicons } from "@expo/vector-icons";
import { router } from "expo-router";
import React from "react";
import { Pressable, StyleSheet, Text, View } from "react-native";

import { FontFamily, Radius, Spacing } from "@/constants/theme";
import { useTheme } from "@/context/ThemeContext";
import {
  useAnalyticsList,
  useAnalyticsResource,
} from "@/hooks/useAnalyticsData";
import {
  fetchCampaignPerformance,
  fetchCouponUsage,
  fetchMostOrderedFood,
  fetchOperationalHealth,
  fetchReferralLeaderboard,
  fetchSalesStatement,
  fetchTopBusinesses,
  fetchTopCustomers,
  fetchTopRiders,
} from "@/services/analyticsApi";
import {
  AnalyticsRange,
  CampaignPerformance,
  CampaignSummary,
} from "@/types/analytics";
import { formatDuration, naira, pct, rangeKey } from "@/utils/analytics";
import {
  BusinessRow,
  CampaignRow,
  CouponUsageRow,
  CustomerRow,
  FoodRow,
  ReferralRow,
  RiderRow,
  StatementRow,
} from "./AnalyticsRows";
import { ListSkeleton, MetricGridSkeleton } from "./AnalyticsSkeletons";

// Every card on the Stats tab shows at most this many rows; MORE opens the
// section's own page (app/analytics/[section].tsx) with the full list.
const PREVIEW = 3;

export type AnalyticsSection =
  | "most-ordered-food"
  | "top-businesses"
  | "top-customers"
  | "top-riders"
  | "sales-statement"
  | "referral-leaderboard"
  | "campaigns"
  | "coupon-usage";

function openSection(section: AnalyticsSection, range: AnalyticsRange) {
  router.push({
    pathname: "/analytics/[section]",
    params: {
      section,
      period: range.period,
      start: range.start ?? "",
      end: range.end ?? "",
    },
  } as any);
}

// ── shared card chrome ──────────────────────────────────────────────────────
function SectionCard({
  title,
  tag,
  onMore,
  children,
}: {
  title: string;
  tag?: string;
  onMore?: () => void;
  children: React.ReactNode;
}) {
  const { colors, isDark } = useTheme();
  return (
    <View
      style={[
        styles.card,
        {
          backgroundColor: isDark
            ? "rgba(27,27,30,0.6)"
            : colors.surfaceContainer,
          borderColor: isDark ? "rgba(255,255,255,0.08)" : colors.border,
        },
      ]}
    >
      <View style={styles.cardHeader}>
        <View style={{ flex: 1 }}>
          <Text style={[styles.cardTitle, { color: colors.onSurface }]}>
            {title}
          </Text>
          {!!tag && (
            <Text style={[styles.tag, { color: colors.onSurfaceVariant }]}>
              {tag}
            </Text>
          )}
        </View>
        {onMore && (
          <Pressable
            onPress={onMore}
            hitSlop={8}
            style={[
              styles.moreBtn,
              { backgroundColor: colors.primaryContainer + "1f" },
            ]}
          >
            <Text style={[styles.moreText, { color: colors.primaryContainer }]}>
              MORE
            </Text>
            <Ionicons
              name="chevron-forward"
              size={12}
              color={colors.primaryContainer}
            />
          </Pressable>
        )}
      </View>
      {children}
    </View>
  );
}

function Body({
  loading,
  error,
  isEmpty,
  onRetry,
  skeleton,
  children,
}: {
  loading: boolean;
  error: string | null;
  isEmpty: boolean;
  onRetry: () => void;
  skeleton: React.ReactNode;
  children: React.ReactNode;
}) {
  const { colors } = useTheme();
  if (loading) return <>{skeleton}</>;
  if (error) {
    return (
      <View style={styles.stateBox}>
        <Text style={[styles.stateText, { color: colors.error }]}>{error}</Text>
        <Pressable
          onPress={onRetry}
          style={[styles.retryBtn, { borderColor: colors.border }]}
        >
          <Text style={[styles.retryText, { color: colors.primaryContainer }]}>
            Retry
          </Text>
        </Pressable>
      </View>
    );
  }
  if (isEmpty) {
    return (
      <View style={styles.stateBox}>
        <Ionicons
          name="bar-chart-outline"
          size={28}
          color={colors.outlineVariant}
        />
        <Text style={[styles.stateText, { color: colors.onSurfaceVariant }]}>
          No data for this period.
        </Text>
      </View>
    );
  }
  return <>{children}</>;
}

// ── paginated previews ──────────────────────────────────────────────────────
export function MostOrderedFoodsCard({ range }: { range: AnalyticsRange }) {
  const l = useAnalyticsList({
    queryKey: `food|${rangeKey(range)}`,
    pageSize: PREVIEW,
    fetchPage: (t, p) => fetchMostOrderedFood(t, range, p),
  });
  return (
    <SectionCard
      title="Most Ordered Foods"
      onMore={() => openSection("most-ordered-food", range)}
    >
      <Body
        loading={l.loading}
        error={l.error}
        isEmpty={l.items.length === 0}
        onRetry={l.retry}
        skeleton={<ListSkeleton />}
      >
        {l.items.map((it, i) => (
          <FoodRow
            key={it.menu_item_id}
            item={it}
            divider={i < l.items.length - 1}
          />
        ))}
      </Body>
    </SectionCard>
  );
}

export function TopBusinessesCard({ range }: { range: AnalyticsRange }) {
  const l = useAnalyticsList({
    queryKey: `biz|${rangeKey(range)}`,
    pageSize: PREVIEW,
    fetchPage: (t, p) => fetchTopBusinesses(t, range, p, "revenue"),
  });
  return (
    <SectionCard
      title="Top Restaurants"
      tag="BY REVENUE"
      onMore={() => openSection("top-businesses", range)}
    >
      <Body
        loading={l.loading}
        error={l.error}
        isEmpty={l.items.length === 0}
        onRetry={l.retry}
        skeleton={<ListSkeleton />}
      >
        {l.items.map((it, i) => (
          <BusinessRow
            key={it.business_id}
            item={it}
            index={i}
            divider={i < l.items.length - 1}
          />
        ))}
      </Body>
    </SectionCard>
  );
}

export function TopCustomersCard({ range }: { range: AnalyticsRange }) {
  const l = useAnalyticsList({
    queryKey: `cust|${rangeKey(range)}`,
    pageSize: PREVIEW,
    fetchPage: (t, p) => fetchTopCustomers(t, range, p, "spend"),
  });
  return (
    <SectionCard
      title="Top Customers"
      tag="BY SPEND"
      onMore={() => openSection("top-customers", range)}
    >
      <Body
        loading={l.loading}
        error={l.error}
        isEmpty={l.items.length === 0}
        onRetry={l.retry}
        skeleton={<ListSkeleton />}
      >
        {l.items.map((it, i) => (
          <CustomerRow
            key={it.customer_id}
            item={it}
            index={i}
            divider={i < l.items.length - 1}
          />
        ))}
      </Body>
    </SectionCard>
  );
}

export function TopRidersCard({ range }: { range: AnalyticsRange }) {
  const l = useAnalyticsList({
    queryKey: `rider|${rangeKey(range)}`,
    pageSize: PREVIEW,
    fetchPage: (t, p) => fetchTopRiders(t, range, p, "deliveries"),
  });
  return (
    <SectionCard
      title="Top Riders"
      tag="BY DELIVERIES"
      onMore={() => openSection("top-riders", range)}
    >
      <Body
        loading={l.loading}
        error={l.error}
        isEmpty={l.items.length === 0}
        onRetry={l.retry}
        skeleton={<ListSkeleton />}
      >
        {l.items.map((it, i) => (
          <RiderRow
            key={String((it as any).rider_id ?? (it as any).driver_id ?? i)}
            item={it}
            index={i}
            divider={i < l.items.length - 1}
          />
        ))}
      </Body>
    </SectionCard>
  );
}

export function SalesStatementCard({ range }: { range: AnalyticsRange }) {
  const l = useAnalyticsList({
    queryKey: `stmt|${rangeKey(range)}`,
    pageSize: PREVIEW,
    fetchPage: (t, p) => fetchSalesStatement(t, range, p),
  });
  return (
    <SectionCard
      title="Sales Statement"
      tag="LATEST ORDERS"
      onMore={() => openSection("sales-statement", range)}
    >
      <Body
        loading={l.loading}
        error={l.error}
        isEmpty={l.items.length === 0}
        onRetry={l.retry}
        skeleton={<ListSkeleton />}
      >
        {l.items.map((it, i) => (
          <StatementRow
            key={it.id}
            item={it}
            divider={i < l.items.length - 1}
          />
        ))}
      </Body>
    </SectionCard>
  );
}

// ── operational health (not paginated → no MORE) ────────────────────────────
export function OperationalHealthCard({ range }: { range: AnalyticsRange }) {
  const { colors, isDark } = useTheme();
  const {
    data: d,
    loading,
    error,
    refetch,
  } = useAnalyticsResource(`health|${rangeKey(range)}`, (t) =>
    fetchOperationalHealth(t, range),
  );

  const tiles = d
    ? [
        {
          id: "delivery",
          icon: "bicycle",
          label: "Avg delivery time",
          value: formatDuration(d.average_delivery_time_seconds),
          note: `${d.delivery_time_sample_size} sample${d.delivery_time_sample_size === 1 ? "" : "s"}`,
          color: colors.primaryContainer,
        },
        {
          id: "fulfil",
          icon: "timer-outline",
          label: "Avg fulfillment time",
          value: formatDuration(d.average_fulfillment_time_seconds),
          note: `${d.fulfillment_time_sample_size} sample${d.fulfillment_time_sample_size === 1 ? "" : "s"}`,
          color: colors.primaryContainer,
        },
        {
          id: "delivered",
          icon: "checkmark-done",
          label: "Delivered",
          value: String(d.delivered_orders_count),
          color: colors.success,
        },
        {
          id: "pending",
          icon: "time-outline",
          label: "Pending",
          value: String(d.pending_orders_count),
          color: colors.primaryContainer,
        },
        {
          id: "progress",
          icon: "sync",
          label: "In progress",
          value: String(d.in_progress_orders_count),
          color: colors.onSurfaceVariant,
        },
        {
          id: "cancelled",
          icon: "close-circle-outline",
          label: "Cancelled",
          value: String(d.cancelled_orders_count),
          color: colors.error,
        },
        {
          id: "failed",
          icon: "warning-outline",
          label: "Failed",
          value: String(d.failed_orders_count),
          color: colors.error,
        },
      ]
    : [];

  return (
    <SectionCard title="Operational Health">
      <Body
        loading={loading}
        error={error}
        isEmpty={!d}
        onRetry={refetch}
        skeleton={<MetricGridSkeleton count={6} />}
      >
        <View style={styles.metricsGrid}>
          {tiles.map((m) => (
            <View
              key={m.id}
              style={[
                styles.metricCard,
                {
                  backgroundColor: colors.surfaceContainerHigh,
                  borderColor: isDark
                    ? "rgba(255,255,255,0.08)"
                    : colors.border,
                },
              ]}
            >
              <View
                style={[styles.metricIcon, { backgroundColor: m.color + "22" }]}
              >
                <Ionicons
                  name={m.icon as keyof typeof Ionicons.glyphMap}
                  size={14}
                  color={m.color}
                />
              </View>
              <Text style={[styles.metricValue, { color: colors.onSurface }]}>
                {m.value}
              </Text>
              <Text
                style={[styles.metricLabel, { color: colors.onSurfaceVariant }]}
                numberOfLines={2}
              >
                {m.label}
                {m.note ? ` · ${m.note}` : ""}
              </Text>
            </View>
          ))}
        </View>
      </Body>
    </SectionCard>
  );
}

// ── marketing ───────────────────────────────────────────────────────────────
export function ReferralLeaderboardCard({ range }: { range: AnalyticsRange }) {
  const l = useAnalyticsList({
    queryKey: `ref|${rangeKey(range)}`,
    pageSize: PREVIEW,
    fetchPage: (t, p) => fetchReferralLeaderboard(t, range, p),
  });
  return (
    <SectionCard
      title="Referral Leaderboard"
      tag="BY CONVERSIONS"
      onMore={() => openSection("referral-leaderboard", range)}
    >
      <Body
        loading={l.loading}
        error={l.error}
        isEmpty={l.items.length === 0}
        onRetry={l.retry}
        skeleton={<ListSkeleton />}
      >
        {l.items.map((it, i) => (
          <ReferralRow
            key={it.user_id}
            item={it}
            index={i}
            divider={i < l.items.length - 1}
          />
        ))}
      </Body>
    </SectionCard>
  );
}

export function CouponUsageCard({ range }: { range: AnalyticsRange }) {
  const l = useAnalyticsList({
    queryKey: "coupon-usage", // snapshot — not tied to the period
    pageSize: PREVIEW,
    fetchPage: (t, p) => fetchCouponUsage(t, range, p),
  });
  return (
    <SectionCard
      title="Coupon Usage"
      tag={l.loading ? undefined : `${l.count} TOTAL`}
      onMore={() => openSection("coupon-usage", range)}
    >
      <Body
        loading={l.loading}
        error={l.error}
        isEmpty={l.items.length === 0}
        onRetry={l.retry}
        skeleton={<ListSkeleton rows={3} />}
      >
        {l.items.map((it, i) => (
          <CouponUsageRow
            key={it.coupon_id}
            item={it}
            divider={i < l.items.length - 1}
          />
        ))}
      </Body>
    </SectionCard>
  );
}

/**
 * Campaign Performance + Promo Effectiveness from ONE request: the list is
 * the campaign rows, and the Promo tiles read the `summary` block that the
 * same response carries (exposed as `meta.summary` by useAnalyticsList).
 */
export function CampaignCards({ range }: { range: AnalyticsRange }) {
  const { colors, isDark } = useTheme();
  const l = useAnalyticsList<CampaignPerformance>({
    queryKey: `camp|${rangeKey(range)}`,
    pageSize: PREVIEW,
    fetchPage: (t, p) => fetchCampaignPerformance(t, range, p),
  });
  const s = l.meta?.summary as CampaignSummary | undefined;

  const tiles = s
    ? [
        {
          id: "active",
          icon: "megaphone-outline",
          label: "Active campaigns",
          value: `${s.active_campaigns}/${s.total_campaigns}`,
          color: colors.primaryContainer,
        },
        {
          id: "reach",
          icon: "people-outline",
          label: "Total reach",
          value: s.total_reach.toLocaleString(),
          color: colors.onSurfaceVariant,
        },
        {
          id: "conv",
          icon: "checkmark-done",
          label: "Conversions",
          value: s.total_conversions.toLocaleString(),
          color: colors.success,
        },
        {
          id: "rate",
          icon: "trending-up",
          label: "Conversion rate",
          value: pct(s.overall_conversion_rate_percent),
          color: colors.success,
        },
        {
          id: "rev",
          icon: "cash-outline",
          label: "Revenue",
          value: naira(s.total_revenue_ngn),
          color: colors.primaryContainer,
        },
        {
          id: "disc",
          icon: "pricetag-outline",
          label: "Discount given",
          value: naira(s.total_discount_given_ngn),
          color: colors.error,
        },
      ]
    : [];

  return (
    <>
      <SectionCard
        title="Campaign Performance"
        tag={
          s
            ? `${s.active_campaigns} ACTIVE · ${s.total_campaigns} TOTAL`
            : undefined
        }
        onMore={() => openSection("campaigns", range)}
      >
        <Body
          loading={l.loading}
          error={l.error}
          isEmpty={l.items.length === 0}
          onRetry={l.retry}
          skeleton={<ListSkeleton rows={3} />}
        >
          {l.items.map((it, i) => (
            <CampaignRow
              key={it.coupon_id}
              item={it}
              divider={i < l.items.length - 1}
            />
          ))}
        </Body>
      </SectionCard>

      <SectionCard title="Promo Effectiveness">
        <Body
          loading={l.loading}
          error={l.error}
          isEmpty={!s}
          onRetry={l.retry}
          skeleton={<MetricGridSkeleton count={6} />}
        >
          <View style={styles.metricsGrid}>
            {tiles.map((m) => (
              <View
                key={m.id}
                style={[
                  styles.metricCard,
                  {
                    backgroundColor: colors.surfaceContainerHigh,
                    borderColor: isDark
                      ? "rgba(255,255,255,0.08)"
                      : colors.border,
                  },
                ]}
              >
                <View
                  style={[
                    styles.metricIcon,
                    { backgroundColor: m.color + "22" },
                  ]}
                >
                  <Ionicons
                    name={m.icon as keyof typeof Ionicons.glyphMap}
                    size={14}
                    color={m.color}
                  />
                </View>
                <Text style={[styles.metricValue, { color: colors.onSurface }]}>
                  {m.value}
                </Text>
                <Text
                  style={[
                    styles.metricLabel,
                    { color: colors.onSurfaceVariant },
                  ]}
                  numberOfLines={2}
                >
                  {m.label}
                </Text>
              </View>
            ))}
          </View>
        </Body>
      </SectionCard>
    </>
  );
}

const styles = StyleSheet.create({
  card: {
    borderRadius: 24,
    borderWidth: 1,
    padding: Spacing.lg,
    gap: Spacing.md,
  },
  cardHeader: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: Spacing.sm,
  },
  cardTitle: {
    fontFamily: FontFamily.heading,
    fontSize: 18,
    fontWeight: "600",
    letterSpacing: -0.2,
  },
  tag: {
    fontFamily: FontFamily.mono,
    fontSize: 9,
    fontWeight: "500",
    letterSpacing: 1,
    marginTop: 2,
  },
  moreBtn: {
    flexDirection: "row",
    alignItems: "center",
    gap: 2,
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: Radius.full,
  },
  moreText: {
    fontFamily: FontFamily.mono,
    fontSize: 10,
    fontWeight: "700",
    letterSpacing: 1,
  },
  stateBox: {
    alignItems: "center",
    gap: Spacing.sm,
    paddingVertical: Spacing.lg,
  },
  stateText: { fontFamily: FontFamily.body, fontSize: 13, textAlign: "center" },
  retryBtn: {
    paddingHorizontal: 16,
    paddingVertical: 6,
    borderRadius: Radius.full,
    borderWidth: 1,
  },
  retryText: { fontFamily: FontFamily.mono, fontSize: 11, fontWeight: "700" },
  metricsGrid: { flexDirection: "row", flexWrap: "wrap", gap: Spacing.sm },
  metricCard: {
    flexBasis: "47%",
    flexGrow: 1,
    borderRadius: Radius.md,
    borderWidth: 1,
    padding: Spacing.sm,
    gap: 4,
  },
  metricIcon: {
    width: 24,
    height: 24,
    borderRadius: 12,
    alignItems: "center",
    justifyContent: "center",
  },
  metricValue: {
    fontFamily: FontFamily.heading,
    fontSize: 18,
    fontWeight: "700",
  },
  metricLabel: { fontFamily: FontFamily.body, fontSize: 10, lineHeight: 13 },
});
