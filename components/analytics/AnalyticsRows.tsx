/**
 * Row components shared by the stats-page preview cards AND the full-page
 * "More" screens, so both always look identical.
 */

import { FontFamily, Radius, Spacing } from "@/constants/theme";
import { useTheme } from "@/context/ThemeContext";
import {
  CampaignPerformance,
  CouponUsage,
  MostOrderedFood,
  ReferralLeader,
  SalesStatementRow,
  TopBusiness,
  TopCustomer,
  TopRider,
} from "@/types/analytics";
import {
  couponTypeLabel,
  naira,
  pct,
  shortDateTime,
  validityLabel,
} from "@/utils/analytics";
import { Ionicons } from "@expo/vector-icons";
import React from "react";
import { Image, StyleSheet, Text, View } from "react-native";

interface RowProps<T> {
  item: T;
  index?: number;
  divider?: boolean;
}

// ── building blocks ─────────────────────────────────────────────────────────
function Row({
  left,
  title,
  subtitle,
  meta,
  rightTop,
  rightBottom,
  divider,
}: {
  left: React.ReactNode;
  title: string;
  subtitle?: string;
  meta?: string;
  rightTop?: string;
  rightBottom?: React.ReactNode;
  divider?: boolean;
}) {
  const { colors, isDark } = useTheme();
  return (
    <View
      style={[
        styles.row,
        divider && {
          borderBottomWidth: 1,
          borderBottomColor: isDark ? "rgba(255,255,255,0.05)" : colors.border,
        },
      ]}
    >
      {left}
      <View style={styles.info}>
        <Text
          style={[styles.title, { color: colors.onSurface }]}
          numberOfLines={1}
        >
          {title}
        </Text>
        {!!subtitle && (
          <Text
            style={[styles.meta, { color: colors.onSurfaceVariant }]}
            numberOfLines={1}
          >
            {subtitle}
          </Text>
        )}
        {!!meta && (
          <Text
            style={[styles.meta, { color: colors.onSurfaceVariant }]}
            numberOfLines={1}
          >
            {meta}
          </Text>
        )}
      </View>
      <View style={styles.right}>
        {!!rightTop && (
          <Text style={[styles.price, { color: colors.onSurface }]}>
            {rightTop}
          </Text>
        )}
        {rightBottom}
      </View>
    </View>
  );
}

function Thumb({
  uri,
  icon,
}: {
  uri?: string | null;
  icon: keyof typeof Ionicons.glyphMap;
}) {
  const { colors, isDark } = useTheme();
  return (
    <View
      style={[
        styles.thumb,
        {
          backgroundColor: colors.surfaceContainerHighest,
          borderColor: isDark ? "rgba(255,255,255,0.08)" : colors.border,
        },
      ]}
    >
      {uri ? (
        <Image source={{ uri }} style={StyleSheet.absoluteFill} />
      ) : (
        <Ionicons name={icon} size={26} color={colors.primaryContainer} />
      )}
    </View>
  );
}

function RankBadge({ rank }: { rank: number }) {
  const { colors } = useTheme();
  const top = rank <= 3;
  return (
    <View
      style={[
        styles.rank,
        {
          backgroundColor: top
            ? colors.primaryContainer
            : colors.surfaceContainerHighest,
        },
      ]}
    >
      <Text
        style={[
          styles.rankText,
          { color: top ? colors.onPrimaryContainer : colors.onSurfaceVariant },
        ]}
      >
        {rank}
      </Text>
    </View>
  );
}

export function StatusPill({ status }: { status: string }) {
  const { colors } = useTheme();
  const fg =
    status === "delivered" || status === "completed" || status === "active"
      ? colors.success
      : status === "cancelled" || status === "failed"
        ? colors.error
        : status === "pending" || status === "in_escrow"
          ? colors.primaryContainer
          : colors.onSurfaceVariant;
  return (
    <View style={[styles.pill, { backgroundColor: fg + "22" }]}>
      <Text style={[styles.pillText, { color: fg }]} numberOfLines={1}>
        {status.replace(/_/g, " ")}
      </Text>
    </View>
  );
}

const Sub = ({ children }: { children: string }) => {
  const { colors } = useTheme();
  return (
    <Text style={[styles.sub, { color: colors.onSurfaceVariant }]}>
      {children}
    </Text>
  );
};

// ── rows ────────────────────────────────────────────────────────────────────
export function FoodRow({ item, divider }: RowProps<MostOrderedFood>) {
  return (
    <Row
      divider={divider}
      left={<Thumb uri={item.image} icon="fast-food" />}
      title={item.name}
      subtitle={`${item.business_name} · ${item.category_name}`}
      meta={`${item.total_quantity_ordered} sold · ${item.order_count} order${item.order_count === 1 ? "" : "s"}`}
      rightTop={naira(item.unit_price_ngn)}
      rightBottom={<Sub>{`${naira(item.total_revenue_ngn)} total`}</Sub>}
    />
  );
}

export function BusinessRow({
  item,
  index = 0,
  divider,
}: RowProps<TopBusiness>) {
  return (
    <Row
      divider={divider}
      left={<RankBadge rank={item.rank ?? index + 1} />}
      title={item.business_name}
      subtitle={`${item.business_type} · ${item.branches_count} branch${item.branches_count === 1 ? "" : "es"}`}
      meta={`${item.total_orders} order${item.total_orders === 1 ? "" : "s"}`}
      rightTop={naira(item.total_revenue_ngn)}
      rightBottom={
        <Sub>
          {item.rating_count > 0
            ? `★ ${item.avg_rating.toFixed(1)} (${item.rating_count})`
            : "No ratings"}
        </Sub>
      }
    />
  );
}

export function CustomerRow({
  item,
  index = 0,
  divider,
}: RowProps<TopCustomer>) {
  return (
    <Row
      divider={divider}
      left={<RankBadge rank={item.rank ?? index + 1} />}
      title={item.name}
      subtitle={item.email ?? item.phone_number ?? undefined}
      meta={`${item.total_orders} order${item.total_orders === 1 ? "" : "s"} · avg ${naira(item.average_order_value_ngn)}`}
      rightTop={naira(item.total_spent_ngn)}
      rightBottom={
        <Sub>
          {item.last_order_at
            ? `Last: ${shortDateTime(item.last_order_at)}`
            : ""}
        </Sub>
      }
    />
  );
}

// ⚠️ UNVERIFIED shape (sample was empty) — reads several likely field names.
export function RiderRow({ item, index = 0, divider }: RowProps<TopRider>) {
  const r = item as any;
  const name: string =
    r.name ??
    r.driver_name ??
    ([r.first_name, r.last_name].filter(Boolean).join(" ") ||
      `Rider #${r.rider_id ?? r.driver_id ?? r.id ?? "?"}`);
  const deliveries =
    r.total_deliveries ?? r.deliveries ?? r.deliveries_count ?? 0;
  const earnings = r.total_earnings_ngn ?? r.earnings_ngn ?? r.total_earnings;
  const rating = r.avg_rating ?? r.rating;
  return (
    <Row
      divider={divider}
      left={<RankBadge rank={r.rank ?? index + 1} />}
      title={name}
      subtitle={`${deliveries} deliver${deliveries === 1 ? "y" : "ies"}`}
      rightTop={earnings !== undefined ? naira(earnings) : undefined}
      rightBottom={
        <Sub>
          {rating !== undefined && rating !== null
            ? `★ ${Number(rating).toFixed(1)}`
            : ""}
        </Sub>
      }
    />
  );
}

export function StatementRow({ item, divider }: RowProps<SalesStatementRow>) {
  const { colors } = useTheme();
  return (
    <Row
      divider={divider}
      left={
        <View
          style={[
            styles.thumb,
            {
              backgroundColor: colors.surfaceContainerHighest,
              borderColor: colors.border,
            },
          ]}
        >
          <Ionicons
            name="receipt-outline"
            size={24}
            color={colors.primaryContainer}
          />
        </View>
      }
      title={`Order #${item.id}`}
      subtitle={`${item.business_name} · ${item.branch_name}`}
      meta={`${item.customer_name} · ${shortDateTime(item.created_at)}`}
      rightTop={naira(item.grand_total)}
      rightBottom={<StatusPill status={item.status} />}
    />
  );
}

function Stat({ label, value }: { label: string; value: string }) {
  const { colors } = useTheme();
  return (
    <View style={styles.stat}>
      <Text
        style={[styles.statValue, { color: colors.onSurface }]}
        numberOfLines={1}
      >
        {value}
      </Text>
      <Text style={[styles.statLabel, { color: colors.onSurfaceVariant }]}>
        {label}
      </Text>
    </View>
  );
}

export function CampaignRow({ item, divider }: RowProps<CampaignPerformance>) {
  const { colors, isDark } = useTheme();
  return (
    <View
      style={[
        styles.block,
        divider && {
          borderBottomWidth: 1,
          borderBottomColor: isDark ? "rgba(255,255,255,0.05)" : colors.border,
        },
      ]}
    >
      <View style={styles.blockHead}>
        <Text
          style={[styles.title, { color: colors.onSurface, flex: 1 }]}
          numberOfLines={1}
        >
          {item.code}
        </Text>
        <StatusPill status={item.status} />
      </View>
      {!!item.description && (
        <Text
          style={[styles.meta, { color: colors.onSurfaceVariant }]}
          numberOfLines={2}
        >
          {item.description}
        </Text>
      )}
      <Text
        style={[styles.meta, { color: colors.onSurfaceVariant }]}
        numberOfLines={1}
      >
        {[
          item.business_name ?? "Global",
          couponTypeLabel(item.coupon_type),
          item.is_reward ? "Reward" : "Promo",
        ].join(" · ")}
      </Text>
      <View style={styles.statsRow}>
        <Stat label="Reach" value={item.reach.toLocaleString()} />
        <Stat label="Conversions" value={item.conversions.toLocaleString()} />
        <Stat label="Rate" value={pct(item.conversion_rate_percent)} />
        <Stat label="Revenue" value={naira(item.revenue_ngn)} />
      </View>
      <Text style={[styles.meta, { color: colors.onSurfaceVariant }]}>
        {`Discount given ${naira(item.discount_given_ngn)} · ${validityLabel(item.valid_from, item.valid_until)}`}
      </Text>
    </View>
  );
}

export function CouponUsageRow({ item, divider }: RowProps<CouponUsage>) {
  const { colors, isDark } = useTheme();
  const fill = Math.min(100, Math.max(0, item.usage_rate_percent ?? 0));
  const hot = fill >= 90;
  return (
    <View
      style={[
        styles.block,
        divider && {
          borderBottomWidth: 1,
          borderBottomColor: isDark ? "rgba(255,255,255,0.05)" : colors.border,
        },
      ]}
    >
      <View style={styles.blockHead}>
        <Text
          style={[styles.title, { color: colors.onSurface, flex: 1 }]}
          numberOfLines={1}
        >
          {item.code}
        </Text>
        <StatusPill status={item.status} />
      </View>
      <Text
        style={[styles.meta, { color: colors.onSurfaceVariant }]}
        numberOfLines={1}
      >
        {[
          item.business_name ?? "Global",
          couponTypeLabel(item.coupon_type),
          item.is_reward ? "Reward" : "Promo",
        ].join(" · ")}
      </Text>
      <View
        style={[
          styles.barTrack,
          { backgroundColor: colors.surfaceContainerHighest },
        ]}
      >
        <View
          style={[
            styles.barFill,
            {
              width: `${fill}%`,
              backgroundColor: hot ? colors.error : colors.primaryContainer,
            },
          ]}
        />
      </View>
      <View style={styles.blockHead}>
        <Text
          style={[styles.meta, { color: colors.onSurfaceVariant, flex: 1 }]}
        >
          {`${item.uses_count.toLocaleString()}/${item.max_uses.toLocaleString()} used · ${item.remaining_uses.toLocaleString()} left`}
        </Text>
        <Text
          style={[
            styles.sub,
            { color: hot ? colors.error : colors.onSurfaceVariant },
          ]}
        >
          {pct(item.usage_rate_percent)}
        </Text>
      </View>
    </View>
  );
}

export function ReferralRow({
  item,
  index = 0,
  divider,
}: RowProps<ReferralLeader>) {
  return (
    <Row
      divider={divider}
      left={<RankBadge rank={item.rank ?? index + 1} />}
      title={item.name}
      subtitle={`${item.converted_referrals}/${item.total_referrals} converted · ${pct(item.conversion_rate_percent)}`}
      meta={[item.referrer_role, item.email ?? item.phone_number]
        .filter(Boolean)
        .join(" · ")}
      rightTop={naira(item.total_payouts_ngn)}
      rightBottom={
        <Sub>
          {item.flagged_referrals > 0
            ? `${item.flagged_referrals} flagged`
            : item.unpaid_conversions > 0
              ? `${item.unpaid_conversions} unpaid`
              : "Paid up"}
        </Sub>
      }
    />
  );
}

const styles = StyleSheet.create({
  row: {
    flexDirection: "row",
    alignItems: "center",
    gap: Spacing.md,
    paddingVertical: Spacing.sm,
  },
  thumb: {
    width: 56,
    height: 56,
    borderRadius: Radius.xl,
    borderWidth: 1,
    overflow: "hidden",
    alignItems: "center",
    justifyContent: "center",
    flexShrink: 0,
  },
  rank: {
    width: 40,
    height: 40,
    borderRadius: 20,
    alignItems: "center",
    justifyContent: "center",
    flexShrink: 0,
  },
  rankText: { fontFamily: FontFamily.heading, fontSize: 15, fontWeight: "800" },
  info: { flex: 1, gap: 3 },
  title: {
    fontFamily: FontFamily.body,
    fontSize: 15,
    fontWeight: "600",
    letterSpacing: -0.1,
  },
  meta: { fontFamily: FontFamily.mono, fontSize: 10, fontWeight: "500" },
  right: { alignItems: "flex-end", gap: 4, maxWidth: 120 },
  price: {
    fontFamily: FontFamily.mono,
    fontSize: 13,
    fontWeight: "700",
    letterSpacing: 0.2,
  },
  sub: { fontFamily: FontFamily.mono, fontSize: 10, fontWeight: "600" },
  pill: { paddingHorizontal: 8, paddingVertical: 2, borderRadius: Radius.full },
  pillText: {
    fontFamily: FontFamily.mono,
    fontSize: 9,
    fontWeight: "700",
    textTransform: "uppercase",
    letterSpacing: 0.4,
  },
  block: { paddingVertical: Spacing.sm, gap: 6 },
  blockHead: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: Spacing.sm,
  },
  statsRow: {
    flexDirection: "row",
    justifyContent: "space-between",
    marginVertical: 2,
  },
  stat: { alignItems: "flex-start", gap: 2, flexShrink: 1 },
  statValue: { fontFamily: FontFamily.mono, fontSize: 13, fontWeight: "700" },
  statLabel: {
    fontFamily: FontFamily.mono,
    fontSize: 9,
    fontWeight: "500",
    letterSpacing: 0.5,
    textTransform: "uppercase",
  },
  barTrack: { height: 5, borderRadius: 3, overflow: "hidden" },
  barFill: { height: "100%", borderRadius: 3 },
});
