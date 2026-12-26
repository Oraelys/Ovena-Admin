/**
 * app/(tabs)/stats.tsx
 *
 * Analytics / Stats screen — backed by /api/admin/analytics/* and
 * /api/admin/marketing/*.
 *
 * Layout (top → bottom):
 *   TopBar: "Analytics" + the active range label
 *   Controls: [Dataset dropdown] [Period dropdown] [Calendar button]
 *   Timeline scroller ("ALL" + one item per bucket that has data)
 *   Chart card: animated donut + legend (sales-orders endpoint)
 *   Live cards (each: skeleton → data, error + Retry, empty state, MORE):
 *     Sales Statement · Most Ordered Foods · Operational Health ·
 *     Top Riders · Top Customers · Top Restaurants ·
 *     Referral Leaderboard · Campaign Performance + Promo Effectiveness
 *     (one request) · Coupon Usage
 *   Restaurant Ad Performance  ← still mock (no endpoint yet)
 *
 * Interactivity:
 *   - Period dropdown / calendar button change the range for every section
 *     except Coupon Usage (a live snapshot)
 *   - Sales ↔ Orders switches instantly (one request feeds both datasets)
 *   - Timeline taps morph the donut; dataset/range changes re-fan it from 0
 *     (animKey contract, unchanged)
 */

import { useCallback, useEffect, useMemo, useState } from "react";
import {
  Modal,
  ScrollView,
  StyleSheet,
  Text,
  TouchableOpacity,
  TouchableWithoutFeedback,
  View,
} from "react-native";

import { RESTAURANT_AD_PERFORMANCE } from "@/data/growthMetrics";
import { Ionicons } from "@expo/vector-icons";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import ScreenWrapper from "@/components/ScreenWrapper";
import { Skeleton } from "@/components/Skeleton";
import {
  CampaignCards,
  CouponUsageCard,
  MostOrderedFoodsCard,
  OperationalHealthCard,
  ReferralLeaderboardCard,
  SalesStatementCard,
  TopBusinessesCard,
  TopCustomersCard,
  TopRidersCard,
} from "@/components/analytics/AnalyticsSections";
import { DonutSkeleton } from "@/components/analytics/AnalyticsSkeletons";
import { DateRangePicker } from "@/components/analytics/DateRangePicker";
import { DonutChart } from "@/components/analytics/DonutChart";
import { SegmentLegend } from "@/components/analytics/SegmentLegend";
import { TimelineScroller } from "@/components/analytics/TimelineScroller";
import { FontFamily, Radius, Spacing } from "@/constants/theme";
import { useTheme } from "@/context/ThemeContext";
import { DATASET_OPTIONS, DatasetKey } from "@/data/analyticsData";
import { useAnalyticsResource } from "@/hooks/useAnalyticsData";
import { fetchSalesOrders } from "@/services/analyticsApi";
import { AnalyticsPeriod, AnalyticsRange } from "@/types/analytics";
import {
  buildChartPoints,
  compactNaira,
  PERIOD_CHOICES,
  rangeKey,
  rangeLabel,
} from "@/utils/analytics";

// ─── Inline dropdown (modal-based, no native Picker dependency) ───────────────
interface DropdownProps<T extends string> {
  options: { key: T; label: string }[];
  value: T;
  onChange: (v: T) => void;
  label?: string;
}

function Dropdown<T extends string>({
  options,
  value,
  onChange,
  label,
}: DropdownProps<T>) {
  const { colors, isDark } = useTheme();
  const [open, setOpen] = useState(false);

  const selected = options.find((o) => o.key === value);
  const cardBg = isDark ? "#1c1b20" : colors.surfaceContainerLow;
  const border = isDark ? "rgba(255,255,255,0.10)" : colors.border;

  return (
    <>
      <TouchableOpacity
        style={[
          styles.dropdown,
          { backgroundColor: cardBg, borderColor: border },
        ]}
        onPress={() => setOpen(true)}
        activeOpacity={0.8}
      >
        {label && (
          <Text
            style={[styles.dropdownLabel, { color: colors.onSurfaceVariant }]}
          >
            {label}
          </Text>
        )}
        <Text
          style={[styles.dropdownValue, { color: colors.onSurface }]}
          numberOfLines={1}
        >
          {selected?.label}
        </Text>
        <Ionicons
          name="chevron-expand"
          size={14}
          color={colors.onSurfaceVariant}
        />
      </TouchableOpacity>

      <Modal
        transparent
        visible={open}
        animationType="fade"
        onRequestClose={() => setOpen(false)}
      >
        <TouchableWithoutFeedback onPress={() => setOpen(false)}>
          <View style={styles.modalBackdrop} />
        </TouchableWithoutFeedback>
        <View
          style={[
            styles.dropdownMenu,
            { backgroundColor: cardBg, borderColor: border },
          ]}
        >
          {options.map((opt) => (
            <TouchableOpacity
              key={opt.key}
              style={[
                styles.dropdownMenuItem,
                opt.key === value && {
                  backgroundColor: `${colors.primaryContainer}20`,
                },
              ]}
              onPress={() => {
                onChange(opt.key);
                setOpen(false);
              }}
            >
              <Text
                style={[
                  styles.dropdownMenuText,
                  {
                    color:
                      opt.key === value
                        ? colors.primaryContainer
                        : colors.onSurface,
                  },
                ]}
              >
                {opt.label}
              </Text>
              {opt.key === value && (
                <Ionicons
                  name="checkmark"
                  size={16}
                  color={colors.primaryContainer}
                />
              )}
            </TouchableOpacity>
          ))}
        </View>
      </Modal>
    </>
  );
}

// ─── Screen ───────────────────────────────────────────────────────────────────
export default function StatsScreen() {
  const { colors, isDark } = useTheme();
  const insets = useSafeAreaInsets();

  const [dataset, setDataset] = useState<DatasetKey>("sales");
  const [range, setRange] = useState<AnalyticsRange>({ period: "1m" });
  const [activeIndex, setActiveIndex] = useState(0);
  const [pickerOpen, setPickerOpen] = useState(false);

  const key = rangeKey(range);

  // One request feeds BOTH datasets; switching Sales ↔ Orders is instant.
  const {
    data: salesData,
    loading: chartLoading,
    error: chartError,
    refetch: refetchChart,
  } = useAnalyticsResource(`sales|${key}`, (t) => fetchSalesOrders(t, range));

  const chartDataset: "sales" | "orders" =
    dataset === "sales" ? "sales" : "orders";

  const points = useMemo(
    () => (salesData ? buildChartPoints(salesData, chartDataset) : []),
    [salesData, chartDataset],
  );

  // Back to "ALL" whenever the range or dataset changes
  useEffect(() => {
    setActiveIndex(0);
  }, [key, dataset]);

  const activePoint = points[Math.min(activeIndex, points.length - 1)] ?? null;

  // animKey drives TWO animation modes in DonutChart:
  //   Mode A (fan-out from 0): fires when animKey CHANGES → dataset or range switch
  //   Mode B (smooth morph):   fires when animKey stays same → timeline navigation
  // IMPORTANT: do NOT include activeIndex — timeline taps must use Mode B.
  const animKey = `${dataset}_${key}`;

  const formattedTotal = useMemo(() => {
    if (!activePoint) return "—";
    if (chartDataset === "sales") return compactNaira(activePoint.total);
    return activePoint.total >= 1000
      ? `${(activePoint.total / 1000).toFixed(1)}K`
      : String(activePoint.total);
  }, [activePoint, chartDataset]);

  const handlePeriodChange = useCallback((p: AnalyticsPeriod) => {
    if (p === "custom") setPickerOpen(true);
    else setRange({ period: p });
  }, []);

  // When a custom range is active, show it as a selectable entry in the dropdown
  const periodOptions = useMemo(
    () =>
      range.period === "custom"
        ? [
            ...PERIOD_CHOICES,
            { key: "custom" as AnalyticsPeriod, label: rangeLabel(range) },
          ]
        : PERIOD_CHOICES,
    [range],
  );

  const cardBg = isDark ? "rgba(27,27,30,0.6)" : colors.surfaceContainer;
  const cardBor = isDark ? "rgba(255,255,255,0.08)" : colors.border;
  const controlBg = isDark ? "#1c1b20" : colors.surfaceContainerLow;
  const controlBor = isDark ? "rgba(255,255,255,0.10)" : colors.border;
  const customActive = range.period === "custom";

  return (
    <ScreenWrapper noPadding>
      {/* ── Top bar ── */}
      <View
        style={[
          styles.topBar,
          {
            paddingTop: insets.top,
            backgroundColor: `${colors.surface}CC`,
            borderBottomColor: isDark
              ? "rgba(255,255,255,0.05)"
              : colors.border,
          },
        ]}
      >
        <Text style={[styles.topBarTitle, { color: colors.primaryContainer }]}>
          Analytics
        </Text>
        <Text style={[styles.topBarSub, { color: colors.onSurfaceVariant }]}>
          {rangeLabel(range).toUpperCase()}
        </Text>
      </View>

      <ScrollView
        style={styles.scroll}
        contentContainerStyle={[
          styles.content,
          { paddingBottom: insets.bottom + 88 },
        ]}
        showsVerticalScrollIndicator={false}
      >
        {/* ── Controls: dataset · period · calendar ── */}
        <View style={styles.controlsRow}>
          <View style={styles.dropdownWrap}>
            <Dropdown
              options={DATASET_OPTIONS}
              value={dataset}
              onChange={setDataset}
              label="VIEW"
            />
          </View>
          <View style={styles.dropdownWrap}>
            <Dropdown
              options={periodOptions}
              value={range.period}
              onChange={handlePeriodChange}
              label="PERIOD"
            />
          </View>
          <TouchableOpacity
            style={[
              styles.calendarBtn,
              {
                backgroundColor: customActive
                  ? colors.primaryContainer
                  : controlBg,
                borderColor: customActive
                  ? colors.primaryContainer
                  : controlBor,
              },
            ]}
            onPress={() => setPickerOpen(true)}
            activeOpacity={0.8}
          >
            <Ionicons
              name="calendar-outline"
              size={20}
              color={
                customActive
                  ? colors.onPrimaryContainer
                  : colors.onSurfaceVariant
              }
            />
          </TouchableOpacity>
        </View>

        {/* ── Timeline scroller ── */}
        {chartLoading ? (
          <Skeleton width="100%" height={60} borderRadius={24} />
        ) : points.length > 0 ? (
          <TimelineScroller
            points={points}
            activeIndex={activeIndex}
            onSelect={setActiveIndex}
          />
        ) : null}

        {/* ── Chart card ── */}
        <View
          style={[
            styles.chartCard,
            { backgroundColor: cardBg, borderColor: cardBor },
          ]}
        >
          {chartLoading ? (
            <DonutSkeleton size={260} />
          ) : chartError ? (
            <View style={styles.chartState}>
              <Text
                style={{
                  color: colors.error,
                  textAlign: "center",
                  fontFamily: FontFamily.body,
                }}
              >
                {chartError}
              </Text>
              <TouchableOpacity
                onPress={refetchChart}
                style={[styles.retryBtn, { borderColor: controlBor }]}
              >
                <Text
                  style={{
                    color: colors.primaryContainer,
                    fontFamily: FontFamily.mono,
                    fontWeight: "700",
                  }}
                >
                  Retry
                </Text>
              </TouchableOpacity>
            </View>
          ) : activePoint ? (
            <>
              <DonutChart
                segments={activePoint.segments}
                totalLabel={formattedTotal}
                subLabel={
                  chartDataset === "sales" ? "Total Sales" : "Total Orders"
                }
                activePeriod={activePoint.label}
                size={260}
                animKey={animKey}
              />
              <View
                style={[
                  styles.legendDivider,
                  { backgroundColor: colors.divider },
                ]}
              />
              {activePoint.segments.length > 0 ? (
                <SegmentLegend
                  segments={activePoint.segments}
                  valuePrefix={chartDataset === "sales" ? "₦" : ""}
                />
              ) : (
                <Text
                  style={{
                    color: colors.onSurfaceVariant,
                    fontFamily: FontFamily.body,
                    fontSize: 13,
                  }}
                >
                  No activity in this period.
                </Text>
              )}
            </>
          ) : null}
        </View>

        {/* ── Live sections ── */}
        <SalesStatementCard range={range} />
        <MostOrderedFoodsCard range={range} />
        <OperationalHealthCard range={range} />
        <TopRidersCard range={range} />
        <TopCustomersCard range={range} />
        <TopBusinessesCard range={range} />
        <ReferralLeaderboardCard range={range} />
        {/* Campaign Performance + Promo Effectiveness share one request */}
        <CampaignCards range={range} />
        <CouponUsageCard range={range} />

        {/* ── Restaurant Ad Performance (mock — no endpoint yet) ── */}
        <View
          style={[
            styles.card,
            { backgroundColor: cardBg, borderColor: cardBor },
          ]}
        >
          <View style={styles.cardHeader}>
            <Text style={[styles.cardTitle, { color: colors.onSurface }]}>
              Restaurant Ad Performance
            </Text>
            <Text style={[styles.viewAll, { color: colors.onSurfaceVariant }]}>
              CTR & ORDERS
            </Text>
          </View>

          {RESTAURANT_AD_PERFORMANCE.slice(0, 3).map((r, i) => (
            <View
              key={r.id}
              style={[
                styles.sellerRow,
                i < Math.min(RESTAURANT_AD_PERFORMANCE.length, 3) - 1 && {
                  borderBottomWidth: 1,
                  borderBottomColor: isDark
                    ? "rgba(255,255,255,0.05)"
                    : colors.border,
                },
              ]}
            >
              <View
                style={[
                  styles.sellerImg,
                  {
                    backgroundColor: colors.surfaceContainerHighest,
                    borderColor: cardBor,
                  },
                ]}
              >
                <Ionicons
                  name="megaphone"
                  size={24}
                  color={colors.primaryContainer}
                />
              </View>
              <View style={styles.sellerInfo}>
                <Text style={[styles.sellerName, { color: colors.onSurface }]}>
                  {r.restaurantName}
                </Text>
                <Text
                  style={[
                    styles.sellerMeta,
                    { color: colors.onSurfaceVariant },
                  ]}
                >
                  {r.impressions.toLocaleString()} impressions ·{" "}
                  {r.clicks.toLocaleString()} clicks
                </Text>
              </View>
              <View style={styles.sellerRight}>
                <Text style={[styles.sellerPrice, { color: colors.onSurface }]}>
                  {r.ctr}
                </Text>
                <Text
                  style={[styles.adOrders, { color: colors.onSurfaceVariant }]}
                >
                  {r.ordersGenerated} orders
                </Text>
              </View>
            </View>
          ))}
        </View>

        {/* ── Calendar range picker ── */}
        <DateRangePicker
          visible={pickerOpen}
          initialStart={range.start}
          initialEnd={range.end}
          onClose={() => setPickerOpen(false)}
          onApply={(start, end) => {
            setRange({ period: "custom", start, end });
            setPickerOpen(false);
          }}
        />
      </ScrollView>
    </ScreenWrapper>
  );
}

const styles = StyleSheet.create({
  topBar: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "flex-end",
    paddingHorizontal: Spacing.gutter,
    paddingBottom: Spacing.sm,
    borderBottomWidth: 1,
    minHeight: 64,
  },
  topBarTitle: {
    fontFamily: FontFamily.heading,
    fontSize: 28,
    fontWeight: "700",
    letterSpacing: -0.5,
    lineHeight: 34,
  },
  topBarSub: {
    fontFamily: FontFamily.mono,
    fontSize: 10,
    fontWeight: "500",
    letterSpacing: 1,
    textTransform: "uppercase",
    marginBottom: 4,
  },
  scroll: { flex: 1 },
  content: {
    padding: Spacing.gutter,
    gap: Spacing.md,
  },

  // Controls
  controlsRow: { flexDirection: "row", gap: Spacing.sm },
  dropdownWrap: { flex: 1 },
  dropdown: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
    borderRadius: Radius.xl,
    borderWidth: 1,
    paddingVertical: 10,
    paddingHorizontal: Spacing.md,
  },
  dropdownLabel: {
    fontFamily: FontFamily.mono,
    fontSize: 9,
    fontWeight: "500",
    letterSpacing: 1,
    textTransform: "uppercase",
  },
  dropdownValue: {
    fontFamily: FontFamily.body,
    fontSize: 13,
    fontWeight: "500",
    flex: 1,
  },
  calendarBtn: {
    width: 46,
    alignSelf: "stretch",
    borderRadius: Radius.xl,
    borderWidth: 1,
    alignItems: "center",
    justifyContent: "center",
  },

  // Dropdown modal
  modalBackdrop: {
    ...StyleSheet.absoluteFill,
    backgroundColor: "rgba(0,0,0,0.5)",
  },
  dropdownMenu: {
    position: "absolute",
    top: "25%",
    left: Spacing.gutter,
    right: Spacing.gutter,
    borderRadius: Radius.xl,
    borderWidth: 1,
    overflow: "hidden",
    zIndex: 100,
  },
  dropdownMenuItem: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    paddingVertical: Spacing.md,
    paddingHorizontal: Spacing.lg,
  },
  dropdownMenuText: {
    fontFamily: FontFamily.body,
    fontSize: 15,
    fontWeight: "500",
  },

  // Chart card
  chartCard: {
    borderRadius: 28,
    borderWidth: 1,
    padding: Spacing.lg,
    gap: Spacing.lg,
    alignItems: "center",
  },
  chartState: {
    alignItems: "center",
    gap: Spacing.sm,
    paddingVertical: Spacing.xl,
  },
  retryBtn: {
    paddingHorizontal: 18,
    paddingVertical: 8,
    borderRadius: Radius.full,
    borderWidth: 1,
  },
  legendDivider: {
    height: 1,
    width: "100%",
    marginVertical: Spacing.xs,
  },

  // Generic card (Restaurant Ad Performance, still mock)
  card: {
    borderRadius: 24,
    borderWidth: 1,
    padding: Spacing.lg,
    gap: Spacing.md,
  },
  cardHeader: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
  },
  cardTitle: {
    fontFamily: FontFamily.heading,
    fontSize: 18,
    fontWeight: "600",
    letterSpacing: -0.2,
  },
  viewAll: {
    fontFamily: FontFamily.mono,
    fontSize: 10,
    fontWeight: "500",
    letterSpacing: 1,
    textTransform: "uppercase",
  },
  sellerRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: Spacing.md,
    paddingVertical: Spacing.sm,
  },
  sellerImg: {
    width: 56,
    height: 56,
    borderRadius: Radius.xl,
    borderWidth: 1,
    overflow: "hidden",
    flexShrink: 0,
    justifyContent: "center",
    alignItems: "center",
  },
  sellerInfo: { flex: 1, gap: 3 },
  sellerName: {
    fontFamily: FontFamily.body,
    fontSize: 15,
    fontWeight: "600",
    letterSpacing: -0.1,
  },
  sellerMeta: {
    fontFamily: FontFamily.mono,
    fontSize: 10,
    fontWeight: "500",
  },
  sellerRight: { alignItems: "flex-end", gap: 3 },
  sellerPrice: {
    fontFamily: FontFamily.mono,
    fontSize: 14,
    fontWeight: "600",
    letterSpacing: 0.3,
  },
  adOrders: { fontFamily: FontFamily.mono, fontSize: 10, fontWeight: "600" },
});
