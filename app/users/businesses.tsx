/**
 * app/users/businesses.tsx
 *
 * All businesses — reached from the Users hub (app/(tabs)/users.tsx).
 * Backed by GET /api/admin/employees/businesses/ through the shared store in
 * hooks/useBusinesses (every page is loaded up front, so the numbers in the
 * summary strip are exact, and search / filters cover EVERY business).
 *
 * Tapping a row opens the single-business page,
 * app/users/restaurant/[restaurantId].tsx (the route name predates this
 * screen; the param is the business id).
 *
 * Filters: All · Onboarded · Pending onboarding · No admin account.
 * Search: name, address, business email/phone, admin email/phone.
 */

import { Ionicons } from '@expo/vector-icons';
import React, { useCallback, useMemo, useState } from 'react';
import {
  ActivityIndicator,
  FlatList,
  Pressable,
  RefreshControl,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { router, Stack } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import ScreenWrapper from '@/components/ScreenWrapper';
import { FontFamily, Radius, Spacing } from '@/constants/theme';
import { useTheme } from '@/context/ThemeContext';
import { useBusinesses } from '@/hooks/useBusinesses';
import { ManagedBusiness } from '@/types/businessManagement';
import { branchesLabel, businessInitial, businessTypeLabel, formatDate } from '@/utils/businesses';
import { fmtInt, withAlpha } from '@/utils/format';

type Colors = ReturnType<typeof useTheme>['colors'];
type Filter = 'all' | 'onboarded' | 'pending' | 'noadmin';

const FILTERS: { key: Filter; label: string }[] = [
  { key: 'all', label: 'All' },
  { key: 'onboarded', label: 'Onboarded' },
  { key: 'pending', label: 'Pending onboarding' },
  { key: 'noadmin', label: 'No admin account' },
];

function matches(b: ManagedBusiness, filter: Filter): boolean {
  switch (filter) {
    case 'onboarded': return b.onboarding_complete;
    case 'pending':   return !b.onboarding_complete;
    case 'noadmin':   return !b.admin_user;
    default:          return true;
  }
}

export default function BusinessesScreen() {
  const { colors } = useTheme();
  const insets = useSafeAreaInsets();
  const { businesses, loaded, loading, error, refresh } = useBusinesses();
  const [query, setQuery] = useState('');
  const [filter, setFilter] = useState<Filter>('all');

  const onboardedCount = useMemo(() => businesses.filter((b) => b.onboarding_complete).length, [businesses]);
  const pendingCount = businesses.length - onboardedCount;

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    return businesses.filter((b) => {
      if (!matches(b, filter)) return false;
      if (!q) return true;
      return (
        b.business_name.toLowerCase().includes(q) ||
        (b.business_address ?? '').toLowerCase().includes(q) ||
        (b.email ?? '').toLowerCase().includes(q) ||
        (b.phone_number ?? '').toLowerCase().includes(q) ||
        (b.admin_user?.email ?? '').toLowerCase().includes(q) ||
        (b.admin_user?.phone_number ?? '').toLowerCase().includes(q)
      );
    });
  }, [businesses, query, filter]);

  const handleRefresh = useCallback(() => {
    refresh();
  }, [refresh]);

  return (
    <ScreenWrapper>
      <Stack.Screen options={{ title: 'Businesses' }} />

      <FlatList
        data={filtered}
        keyExtractor={(b) => String(b.id)}
        contentContainerStyle={[styles.listContent, { paddingBottom: insets.bottom + Spacing.xl }]}
        ItemSeparatorComponent={() => <View style={{ height: Spacing.sm }} />}
        keyboardShouldPersistTaps="handled"
        refreshControl={<RefreshControl refreshing={loading && loaded} onRefresh={handleRefresh} />}
        ListHeaderComponent={
          <View style={styles.header}>
            {/* ── summary ── */}
            <View style={[styles.summary, { borderColor: colors.borderSubtle, backgroundColor: colors.surfaceContainer }]}>
              <SummaryStat value={loaded ? fmtInt(businesses.length) : '—'} label="Businesses" colors={colors} />
              <View style={[styles.summaryDivider, { backgroundColor: colors.borderSubtle }]} />
              <SummaryStat value={loaded ? fmtInt(onboardedCount) : '—'} label="Onboarded" colors={colors} tone={colors.success} />
              <View style={[styles.summaryDivider, { backgroundColor: colors.borderSubtle }]} />
              <SummaryStat value={loaded ? fmtInt(pendingCount) : '—'} label="Pending" colors={colors} tone={pendingCount > 0 ? colors.primaryContainer : undefined} />
            </View>

            {/* ── search ── */}
            <View style={[styles.searchWrap, { backgroundColor: colors.surfaceContainer, borderColor: colors.borderSubtle }]}>
              <Ionicons name="search-outline" size={18} color={colors.onSurfaceVariant} />
              <TextInput
                style={[styles.searchInput, { color: colors.onSurface }]}
                placeholder="Search by name, address, email or phone..."
                placeholderTextColor={colors.onSurfaceVariant + '80'}
                value={query}
                onChangeText={setQuery}
                returnKeyType="search"
              />
              {query.length > 0 && (
                <Pressable onPress={() => setQuery('')} hitSlop={8}>
                  <Ionicons name="close-circle" size={18} color={colors.onSurfaceVariant} />
                </Pressable>
              )}
            </View>

            {/* ── filter chips ── */}
            <FlatList
              data={FILTERS}
              keyExtractor={(f) => f.key}
              horizontal
              showsHorizontalScrollIndicator={false}
              style={styles.chipList}
              contentContainerStyle={styles.chipRow}
              renderItem={({ item }) => {
                const active = filter === item.key;
                return (
                  <Pressable
                    onPress={() => setFilter(item.key)}
                    style={[
                      styles.chip,
                      { borderColor: colors.borderSubtle, backgroundColor: colors.surfaceContainer },
                      active && { backgroundColor: colors.primaryContainer, borderColor: colors.primaryContainer },
                    ]}
                  >
                    <Text style={[styles.chipText, { color: active ? colors.onPrimaryContainer : colors.onSurfaceVariant }]}>
                      {item.label}
                    </Text>
                  </Pressable>
                );
              }}
            />

            {!!error && (
              <View style={styles.errorRow}>
                <Text style={[styles.errorText, { color: colors.error }]}>{error}</Text>
                <Pressable onPress={handleRefresh} hitSlop={8}>
                  <Text style={[styles.retry, { color: colors.primaryContainer }]}>Retry</Text>
                </Pressable>
              </View>
            )}
            {loading && !loaded && (
              <ActivityIndicator color={colors.primaryContainer} style={{ paddingVertical: Spacing.xl }} />
            )}
          </View>
        }
        ListEmptyComponent={
          loaded ? (
            <Text style={[styles.empty, { color: colors.onSurfaceVariant }]}>
              {query.trim() || filter !== 'all' ? 'No businesses match.' : 'No businesses found.'}
            </Text>
          ) : null
        }
        ListFooterComponent={
          loaded && businesses.length > 0 ? (
            <Text style={[styles.countFooter, { color: colors.onSurfaceVariant }]}>
              {filtered.length === businesses.length
                ? `${businesses.length} businesses`
                : `${filtered.length} of ${businesses.length} businesses`}
            </Text>
          ) : null
        }
        renderItem={({ item }) => (
          <BusinessRow
            business={item}
            colors={colors}
            onPress={() =>
              router.push({ pathname: '/users/restaurant/[restaurantId]', params: { restaurantId: String(item.id) } } as any)
            }
          />
        )}
      />
    </ScreenWrapper>
  );
}

function SummaryStat({ value, label, colors, tone }: { value: string; label: string; colors: Colors; tone?: string }) {
  return (
    <View style={styles.summaryStat}>
      <Text style={[styles.summaryValue, { color: tone ?? colors.onSurface }]}>{value}</Text>
      <Text style={[styles.summaryLabel, { color: colors.onSurfaceVariant }]}>{label}</Text>
    </View>
  );
}

function BusinessRow({ business: b, colors, onPress }: { business: ManagedBusiness; colors: Colors; onPress: () => void }) {
  const accent = b.onboarding_complete ? colors.success : colors.primaryContainer;

  return (
    <Pressable
      onPress={onPress}
      style={({ pressed }) => [
        styles.row,
        { backgroundColor: colors.surfaceContainer, borderColor: colors.borderSubtle, opacity: pressed ? 0.85 : 1 },
      ]}
    >
      <View style={[styles.monogram, { backgroundColor: withAlpha(accent, '22') }]}>
        <Text style={[styles.monogramText, { color: accent }]}>{businessInitial(b)}</Text>
      </View>

      <View style={styles.rowMain}>
        <Text style={[styles.rowTitle, { color: colors.onSurface }]} numberOfLines={1}>{b.business_name}</Text>
        <Text style={[styles.rowMeta, { color: colors.onSurfaceVariant }]} numberOfLines={1}>
          {b.business_address || 'No address'}
        </Text>
        <Text style={[styles.rowMeta, { color: colors.onSurfaceVariant }]} numberOfLines={1}>
          {businessTypeLabel(b.business_type)} · {branchesLabel(b.branches_count)} · Added {formatDate(b.created_at)}
        </Text>
        <View style={styles.pills}>
          {!b.onboarding_complete && <Pill label="Onboarding pending" color={colors.primaryContainer} />}
          {!b.admin_user && <Pill label="No admin" color={colors.onSurfaceVariant} />}
          {!!b.country && b.country !== 'NG' && <Pill label={b.country} color={colors.onSurfaceVariant} />}
        </View>
      </View>

      <Ionicons name="chevron-forward" size={16} color={colors.onSurfaceVariant} />
    </Pressable>
  );
}

function Pill({ label, color }: { label: string; color: string }) {
  return (
    <View style={[styles.pill, { backgroundColor: withAlpha(color, '22') }]}>
      <Text style={[styles.pillText, { color }]}>{label}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  listContent: { paddingHorizontal: Spacing.gutter, flexGrow: 1 },
  header: { gap: Spacing.sm, paddingBottom: Spacing.sm },

  summary: { flexDirection: 'row', alignItems: 'center', borderWidth: 1, borderRadius: Radius.lg, paddingVertical: Spacing.md },
  summaryStat: { flex: 1, alignItems: 'center', gap: 2 },
  summaryValue: { fontFamily: FontFamily.heading, fontSize: 26, fontWeight: '700', letterSpacing: -0.8 },
  summaryLabel: { fontFamily: FontFamily.body, fontSize: 11 },
  summaryDivider: { width: StyleSheet.hairlineWidth, alignSelf: 'stretch' },

  searchWrap: {
    flexDirection: 'row', alignItems: 'center', gap: Spacing.xs,
    borderWidth: 1, borderRadius: Radius.full, paddingHorizontal: Spacing.md, height: 44,
  },
  searchInput: { flex: 1, fontFamily: FontFamily.body, fontSize: 13, height: '100%' },
  chipList: { flexGrow: 0, marginHorizontal: -Spacing.gutter },
  chipRow: { gap: 8, paddingHorizontal: Spacing.gutter },
  chip: { paddingVertical: 8, paddingHorizontal: 14, borderRadius: 16, borderWidth: 1 },
  chipText: { fontFamily: FontFamily.mono, fontSize: 12, fontWeight: '500', letterSpacing: 0.3 },

  errorRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: Spacing.sm },
  errorText: { flex: 1, fontFamily: FontFamily.body, fontSize: 12 },
  retry: { fontFamily: FontFamily.body, fontSize: 13, fontWeight: '700' },
  empty: { fontFamily: FontFamily.body, fontSize: 13, textAlign: 'center', marginTop: Spacing.lg },
  countFooter: { fontFamily: FontFamily.mono, fontSize: 10, textAlign: 'center', paddingVertical: Spacing.sm, letterSpacing: 0.5 },

  row: { flexDirection: 'row', alignItems: 'center', gap: Spacing.sm, borderWidth: 1, borderRadius: Radius.lg, padding: Spacing.sm },
  monogram: { width: 46, height: 46, borderRadius: Radius.md, alignItems: 'center', justifyContent: 'center' },
  monogramText: { fontFamily: FontFamily.heading, fontSize: 20, fontWeight: '700' },
  rowMain: { flex: 1, gap: 2 },
  rowTitle: { fontFamily: FontFamily.heading, fontSize: 14, fontWeight: '700' },
  rowMeta: { fontFamily: FontFamily.body, fontSize: 12 },
  pills: { flexDirection: 'row', flexWrap: 'wrap', gap: 4, marginTop: 3 },
  pill: { paddingHorizontal: 8, paddingVertical: 2, borderRadius: Radius.full },
  pillText: { fontFamily: FontFamily.body, fontSize: 10, fontWeight: '700' },
});