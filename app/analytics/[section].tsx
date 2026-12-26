/**
 * app/analytics/[section].tsx
 *
 * Full view for a paginated analytics list. Opened from the MORE button on
 * the Analytics tab; receives the period/range through route params.
 *
 * Filters:
 *  - Period chips + calendar        → server-side (refetches)
 *  - Sort chips (Top* lists)        → server-side `sort_by` (refetches)
 *  - Search                         → server-side (`search` param, debounced,
 *                                      reloads from the first page), so rows
 *                                      beyond the loaded pages are found. The
 *                                      row text match below is kept as a
 *                                      safety net: if an endpoint ignores
 *                                      `search`, the box still narrows what
 *                                      was loaded (see services/searchConfig.ts)
 *  - Category / Status chips        → client-side over the rows loaded so far
 */

import { Ionicons } from "@expo/vector-icons";
import { router, useLocalSearchParams } from "expo-router";
import React, { useMemo, useState } from "react";
import {
  ActivityIndicator,
  FlatList,
  Pressable,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import {
  BusinessRow,
  CampaignRow,
  CouponUsageRow,
  CustomerRow,
  FoodRow,
  ReferralRow,
  RiderRow,
  StatementRow,
} from "@/components/analytics/AnalyticsRows";
import { ListSkeleton } from "@/components/analytics/AnalyticsSkeletons";
import { DateRangePicker } from "@/components/analytics/DateRangePicker";
import ScreenWrapper from "@/components/ScreenWrapper";
import { FontFamily, Radius, Spacing } from "@/constants/theme";
import { useTheme } from "@/context/ThemeContext";
import { useAnalyticsList } from "@/hooks/useAnalyticsData";
import { useDebouncedValue } from "@/hooks/useDebouncedValue";
import { SEARCH_DEBOUNCE_MS } from "@/services/searchConfig";
import {
  fetchCampaignPerformance,
  fetchCouponUsage,
  fetchMostOrderedFood,
  fetchReferralLeaderboard,
  fetchSalesStatement,
  fetchTopBusinesses,
  fetchTopCustomers,
  fetchTopRiders,
  PageParams,
} from "@/services/analyticsApi";
import {
  AnalyticsPage,
  AnalyticsPeriod,
  AnalyticsRange,
} from "@/types/analytics";
import { PERIOD_CHOICES, rangeKey, rangeLabel } from "@/utils/analytics";

type SectionKey =
  | "most-ordered-food"
  | "top-businesses"
  | "top-customers"
  | "top-riders"
  | "sales-statement"
  | "campaigns"
  | "coupon-usage"
  | "referral-leaderboard";

interface SectionConfig {
  title: string;
  sorts?: { key: string; label: string }[];
  fetch: (
    token: string,
    range: AnalyticsRange,
    page: PageParams,
    sort?: string,
  ) => Promise<AnalyticsPage<any>>;
  filterBy?: { label: string; value: (item: any) => string };
  searchText: (item: any) => string;
  keyOf: (item: any, index: number) => string;
  render: (item: any, index: number) => React.ReactNode;
  usesRange?: boolean; // if false, ignores period/range and always fetches all
}

const SECTIONS: Record<SectionKey, SectionConfig> = {
  "most-ordered-food": {
    title: "Most Ordered Foods",
    fetch: (t, r, p) => fetchMostOrderedFood(t, r, p),
    filterBy: { label: "Category", value: (i) => i.category_name ?? "Other" },
    searchText: (i) => `${i.name} ${i.business_name} ${i.category_name}`,
    keyOf: (i) => String(i.menu_item_id),
    render: (i) => <FoodRow item={i} />,
  },
  "top-businesses": {
    title: "Top Restaurants",
    sorts: [
      { key: "revenue", label: "Revenue" },
      { key: "orders", label: "Orders" },
      { key: "rating", label: "Rating" },
    ],
    fetch: (t, r, p, s) => fetchTopBusinesses(t, r, p, s),
    searchText: (i) => `${i.business_name} ${i.business_type}`,
    keyOf: (i) => String(i.business_id),
    render: (i, idx) => <BusinessRow item={i} index={idx} />,
  },
  "top-customers": {
    title: "Top Customers",
    sorts: [
      { key: "spend", label: "Spend" },
      { key: "orders", label: "Orders" },
    ],
    fetch: (t, r, p, s) => fetchTopCustomers(t, r, p, s),
    searchText: (i) => `${i.name} ${i.email ?? ""} ${i.phone_number ?? ""}`,
    keyOf: (i) => String(i.customer_id),
    render: (i, idx) => <CustomerRow item={i} index={idx} />,
  },
  "top-riders": {
    title: "Top Riders",
    sorts: [
      { key: "deliveries", label: "Deliveries" },
      { key: "earnings", label: "Earnings" },
      { key: "rating", label: "Rating" },
    ],
    fetch: (t, r, p, s) => fetchTopRiders(t, r, p, s),
    searchText: (i) => JSON.stringify(i),
    keyOf: (i, idx) => String(i.rider_id ?? i.driver_id ?? idx),
    render: (i, idx) => <RiderRow item={i} index={idx} />,
  },
  "sales-statement": {
    title: "Sales Statement",
    fetch: (t, r, p) => fetchSalesStatement(t, r, p),
    filterBy: { label: "Status", value: (i) => i.status ?? "unknown" },
    searchText: (i) =>
      `${i.id} ${i.business_name} ${i.branch_name} ${i.customer_name} ${i.sale_reference ?? ""}`,
    keyOf: (i) => String(i.id),
    render: (i) => <StatementRow item={i} />,
  },
  "referral-leaderboard": {
    title: "Referral Leaderboard",
    fetch: (t, r, p) => fetchReferralLeaderboard(t, r, p),
    filterBy: { label: "Role", value: (i) => i.referrer_role ?? "unknown" },
    searchText: (i) => `${i.name} ${i.email ?? ""} ${i.phone_number ?? ""}`,
    keyOf: (i) => String(i.user_id),
    render: (i, idx) => <ReferralRow item={i} index={idx} />,
  },
  campaigns: {
    title: "Campaign Performance",
    fetch: (t, r, p) => fetchCampaignPerformance(t, r, p),
    filterBy: { label: "Status", value: (i) => i.status ?? "unknown" },
    searchText: (i) =>
      `${i.code} ${i.description ?? ""} ${i.business_name ?? ""}`,
    keyOf: (i) => String(i.coupon_id),
    render: (i) => <CampaignRow item={i} />,
  },
  "coupon-usage": {
    title: "Coupon Usage",
    usesRange: false,
    fetch: (t, r, p) => fetchCouponUsage(t, r, p),
    filterBy: { label: "Status", value: (i) => i.status ?? "unknown" },
    searchText: (i) => `${i.code} ${i.business_name ?? ""}`,
    keyOf: (i) => String(i.coupon_id),
    render: (i) => <CouponUsageRow item={i} />,
  },
};

const VALID_PERIODS: AnalyticsPeriod[] = [
  "daily",
  "1w",
  "1m",
  "6m",
  "1y",
  "custom",
];

function rangeFromParams(p: {
  period?: string;
  start?: string;
  end?: string;
}): AnalyticsRange {
  const period = VALID_PERIODS.includes(p.period as AnalyticsPeriod)
    ? (p.period as AnalyticsPeriod)
    : "1m";
  if (period === "custom" && p.start && p.end)
    return { period, start: p.start, end: p.end };
  return { period: period === "custom" ? "1m" : period };
}

export default function AnalyticsSectionScreen() {
  const { colors, isDark } = useTheme();
  const insets = useSafeAreaInsets();
  const params = useLocalSearchParams<{
    section?: string;
    period?: string;
    start?: string;
    end?: string;
  }>();

  const section =
    (params.section as SectionKey) in SECTIONS
      ? (params.section as SectionKey)
      : "most-ordered-food";
  const config = SECTIONS[section];

  const [range, setRange] = useState<AnalyticsRange>(() =>
    rangeFromParams(params),
  );
  const [sort, setSort] = useState<string | undefined>(config.sorts?.[0]?.key);
  const [filter, setFilter] = useState("all");
  const [search, setSearch] = useState("");
  const [pickerOpen, setPickerOpen] = useState(false);

  const debouncedSearch = useDebouncedValue(search.trim(), SEARCH_DEBOUNCE_MS);

  const list = useAnalyticsList<any>({
    queryKey: `${section}|${sort ?? ""}|${rangeKey(range)}|${debouncedSearch}`,
    pageSize: 20,
    fetchPage: (t, p) =>
      config.fetch(t, range, { ...p, search: debouncedSearch || undefined }, sort),
  });

  const filterOptions = useMemo(() => {
    if (!config.filterBy) return [];
    const set = new Set<string>();
    list.items.forEach((i) => set.add(config.filterBy!.value(i)));
    return ["all", ...Array.from(set)];
  }, [list.items, config]);
  const activeFilter = filterOptions.includes(filter) ? filter : "all";

  const visible = useMemo(() => {
    const q = search.trim().toLowerCase();
    return list.items.filter((i) => {
      if (
        config.filterBy &&
        activeFilter !== "all" &&
        config.filterBy.value(i) !== activeFilter
      )
        return false;
      if (q && !config.searchText(i).toLowerCase().includes(q)) return false;
      return true;
    });
  }, [list.items, search, activeFilter, config]);

  const cardBg = isDark ? "#1c1b20" : colors.surfaceContainerLow;
  const border = isDark ? "rgba(255,255,255,0.07)" : colors.border;

  const Chip = ({
    label,
    active,
    onPress,
    icon,
  }: {
    label: string;
    active: boolean;
    onPress: () => void;
    icon?: keyof typeof Ionicons.glyphMap;
  }) => (
    <Pressable
      onPress={onPress}
      style={[
        styles.chip,
        {
          borderColor: border,
          backgroundColor: active ? colors.primaryContainer : cardBg,
        },
      ]}
    >
      {icon && (
        <Ionicons
          name={icon}
          size={13}
          color={active ? colors.onPrimaryContainer : colors.onSurfaceVariant}
        />
      )}
      <Text
        style={[
          styles.chipText,
          {
            color: active ? colors.onPrimaryContainer : colors.onSurfaceVariant,
          },
        ]}
      >
        {label}
      </Text>
    </Pressable>
  );

  // Built as an element (not a component) so the TextInput keeps focus while typing.
  const header = (
    <View style={{ gap: Spacing.sm, marginBottom: Spacing.sm }}>
      {config.usesRange !== false && (
        <ScrollView
          horizontal
          showsHorizontalScrollIndicator={false}
          style={{ flexGrow: 0 }}
          contentContainerStyle={styles.chipRow}
        >
          {PERIOD_CHOICES.map((p) => (
            <Chip
              key={p.key}
              label={p.label}
              active={range.period === p.key}
              onPress={() => setRange({ period: p.key })}
            />
          ))}
          <Chip
            icon="calendar-outline"
            label={range.period === "custom" ? rangeLabel(range) : "Custom"}
            active={range.period === "custom"}
            onPress={() => setPickerOpen(true)}
          />
        </ScrollView>
      )}

      {!!config.sorts && (
        <ScrollView
          horizontal
          showsHorizontalScrollIndicator={false}
          style={{ flexGrow: 0 }}
          contentContainerStyle={styles.chipRow}
        >
          <Text style={[styles.chipLabel, { color: colors.onSurfaceVariant }]}>
            SORT
          </Text>
          {config.sorts.map((s) => (
            <Chip
              key={s.key}
              label={s.label}
              active={sort === s.key}
              onPress={() => setSort(s.key)}
            />
          ))}
        </ScrollView>
      )}

      {filterOptions.length > 1 && (
        <ScrollView
          horizontal
          showsHorizontalScrollIndicator={false}
          style={{ flexGrow: 0 }}
          contentContainerStyle={styles.chipRow}
        >
          <Text style={[styles.chipLabel, { color: colors.onSurfaceVariant }]}>
            {config.filterBy!.label.toUpperCase()}
          </Text>
          {filterOptions.map((o) => (
            <Chip
              key={o}
              label={o === "all" ? "All" : o.replace(/_/g, " ")}
              active={activeFilter === o}
              onPress={() => setFilter(o)}
            />
          ))}
        </ScrollView>
      )}

      <View
        style={[
          styles.searchWrap,
          { backgroundColor: cardBg, borderColor: border },
        ]}
      >
        <Ionicons
          name="search-outline"
          size={18}
          color={colors.onSurfaceVariant}
        />
        <TextInput
          style={[styles.searchInput, { color: colors.onSurface }]}
          placeholder="Search…"
          placeholderTextColor={colors.onSurfaceVariant + "80"}
          value={search}
          onChangeText={setSearch}
          selectionColor={colors.primaryContainer}
          returnKeyType="search"
        />
        {search.length > 0 && (
          <Pressable onPress={() => setSearch("")} hitSlop={8}>
            <Ionicons
              name="close-circle"
              size={18}
              color={colors.onSurfaceVariant}
            />
          </Pressable>
        )}
      </View>
    </View>
  );

  return (
    <ScreenWrapper noPadding>
      <View
        style={[
          styles.topBar,
          {
            paddingTop: insets.top,
            backgroundColor: colors.surfaceContainerLowest,
            borderBottomColor: border,
          },
        ]}
      >
        <Pressable
          onPress={() => router.back()}
          hitSlop={10}
          style={styles.backBtn}
        >
          <Ionicons
            name="arrow-back"
            size={22}
            color={colors.primaryContainer}
          />
        </Pressable>
        <View style={{ flex: 1 }}>
          <Text
            style={[styles.topTitle, { color: colors.onSurface }]}
            numberOfLines={1}
          >
            {config.title}
          </Text>
          <Text style={[styles.topSub, { color: colors.onSurfaceVariant }]}>
            {list.loading
              ? "LOADING…"
              : `${list.count} TOTAL${config.usesRange !== false ? ` · ${rangeLabel(range).toUpperCase()}` : ""}`}
          </Text>
        </View>
      </View>

      <FlatList
        data={list.loading ? [] : visible}
        keyExtractor={(item, i) => config.keyOf(item, i)}
        contentContainerStyle={[
          styles.content,
          { paddingBottom: insets.bottom + Spacing.xl },
        ]}
        keyboardShouldPersistTaps="handled"
        showsVerticalScrollIndicator={false}
        ListHeaderComponent={header}
        renderItem={({ item, index }) => (
          <View
            style={[
              styles.rowCard,
              { backgroundColor: cardBg, borderColor: border },
            ]}
          >
            {config.render(item, index)}
          </View>
        )}
        refreshControl={
          <RefreshControl
            refreshing={list.refreshing}
            onRefresh={list.refresh}
            tintColor={colors.primaryContainer}
          />
        }
        onEndReachedThreshold={0.4}
        onEndReached={() => {
          if (list.hasMore && !list.loadingMore) list.loadMore();
        }}
        ListEmptyComponent={
          list.loading ? (
            <ListSkeleton rows={8} />
          ) : list.error ? (
            <View style={styles.stateBox}>
              <Text
                style={{
                  color: colors.error,
                  textAlign: "center",
                  fontFamily: FontFamily.body,
                }}
              >
                {list.error}
              </Text>
              <Pressable
                onPress={list.retry}
                style={[styles.retryBtn, { borderColor: border }]}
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
              </Pressable>
            </View>
          ) : (
            <View style={styles.stateBox}>
              <Ionicons
                name="bar-chart-outline"
                size={40}
                color={colors.outlineVariant}
              />
              <Text
                style={{
                  color: colors.onSurfaceVariant,
                  fontFamily: FontFamily.body,
                }}
              >
                {list.items.length > 0
                  ? "Nothing matches your filters."
                  : "No data for this period."}
              </Text>
            </View>
          )
        }
        ListFooterComponent={
          list.loadingMore ? (
            <ActivityIndicator
              style={{ paddingVertical: Spacing.md }}
              color={colors.primaryContainer}
            />
          ) : null
        }
      />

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
    </ScreenWrapper>
  );
}

const styles = StyleSheet.create({
  topBar: {
    flexDirection: "row",
    alignItems: "center",
    gap: Spacing.sm,
    paddingHorizontal: Spacing.md,
    paddingBottom: Spacing.sm,
    borderBottomWidth: 1,
    minHeight: 64,
  },
  backBtn: {
    width: 36,
    height: 36,
    borderRadius: 18,
    alignItems: "center",
    justifyContent: "center",
  },
  topTitle: {
    fontFamily: FontFamily.heading,
    fontSize: 20,
    fontWeight: "700",
    letterSpacing: -0.3,
  },
  topSub: {
    fontFamily: FontFamily.mono,
    fontSize: 10,
    fontWeight: "500",
    letterSpacing: 0.8,
  },
  content: { padding: Spacing.gutter, gap: Spacing.sm },
  chipRow: { gap: 8, alignItems: "center", paddingRight: Spacing.gutter },
  chipLabel: {
    fontFamily: FontFamily.mono,
    fontSize: 9,
    fontWeight: "600",
    letterSpacing: 1,
  },
  chip: {
    flexDirection: "row",
    alignItems: "center",
    gap: 5,
    paddingVertical: 7,
    paddingHorizontal: 14,
    borderRadius: 16,
    borderWidth: 1,
  },
  chipText: {
    fontFamily: FontFamily.mono,
    fontSize: 12,
    fontWeight: "500",
    letterSpacing: 0.3,
    textTransform: "capitalize",
  },
  searchWrap: {
    flexDirection: "row",
    alignItems: "center",
    gap: Spacing.sm,
    borderRadius: Radius.xl,
    borderWidth: 1,
    paddingHorizontal: Spacing.md,
    height: 48,
  },
  searchInput: {
    flex: 1,
    fontFamily: FontFamily.body,
    fontSize: 14,
    height: "100%",
  },
  rowCard: {
    borderRadius: 24,
    borderWidth: 1,
    paddingHorizontal: Spacing.md,
    marginBottom: Spacing.sm,
  },
  stateBox: { alignItems: "center", gap: Spacing.sm, paddingVertical: 48 },
  retryBtn: {
    paddingHorizontal: 18,
    paddingVertical: 8,
    borderRadius: Radius.full,
    borderWidth: 1,
  },
});
