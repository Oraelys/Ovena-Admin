/**
 * app/users/drivers.tsx
 *
 * Driver management — reached from the Users hub (app/(tabs)/users.tsx).
 *
 * Layout:
 *   Queue band   — accurate TOTALS of what's waiting on an admin (documents
 *                  + applications), from the dashboard stats — not from
 *                  counting loaded rows. Tapping it filters to "Needs review".
 *   Filter chips — All / Needs review / Awaiting approval / Approved /
 *                  Inactive (client-side over loaded pages; see
 *                  hooks/useDriverManagement.ts).
 *   Search       — name, phone, email, plate (over loaded drivers).
 *   Rows         — each carries a coloured LEFT EDGE that says what the
 *                  driver needs:  lava = documents/applications waiting ·
 *                  red = account inactive · grey = awaiting approval ·
 *                  green = approved & active.
 *   Review sheet — tapping a row opens components/drivers/DriverReviewSheet,
 *                  where approve / status / document-review actions live.
 *                  The sheet's driver is looked up from the UNFILTERED list,
 *                  so it stays open even if an action makes the row drop out
 *                  of the current filter.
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
import { Stack } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import ScreenWrapper from '@/components/ScreenWrapper';
import { DriverReviewSheet } from '@/components/drivers/DriverReviewSheet';
import { FontFamily, Radius, Spacing } from '@/constants/theme';
import { useTheme } from '@/context/ThemeContext';
import { useDashboardStats } from '@/hooks/useDashboardStats';
import { DRIVER_FILTERS, useDriverManagement } from '@/hooks/useDriverManagement';
import { ManagedDriver } from '@/types/driverManagement';
import {
  availabilityLabel,
  driverInitials,
  driverName,
  driverTone,
  DriverTone,
  humanize,
  isActive,
  isApproved,
} from '@/utils/drivers';
import { fmtInt, withAlpha } from '@/utils/format';

type Colors = ReturnType<typeof useTheme>['colors'];

export default function DriverManagementScreen() {
  const { colors } = useTheme();
  const insets = useSafeAreaInsets();
  const [query, setQuery] = useState('');
  const [selectedId, setSelectedId] = useState<number | null>(null);

  // Search is SERVER-SIDE: `query` is sent to the drivers endpoint (debounced
  // inside the hook), so drivers on pages that were never loaded are found.
  const {
    drivers, allDrivers, totalCount, filter, setFilter,
    loading, loadingMore, error, hasMore, loadMore, refresh, patchDriver, searchPending,
  } = useDriverManagement(query);
  const { stats, refresh: refreshStats } = useDashboardStats();

  const pendingDocs = stats?.drivers?.pending_documents;
  const pendingApps = stats?.drivers?.pending_onboarding_submissions;

  // The text search already ran on the server; the review chips are the only
  // client-side cut (inside the hook).
  const filtered = drivers;

  const selected = useMemo(
    () => allDrivers.find((d) => d.id === selectedId) ?? null,
    [allDrivers, selectedId],
  );

  const handleRefresh = useCallback(() => {
    refresh();
    refreshStats();
  }, [refresh, refreshStats]);

  const filterLabel = DRIVER_FILTERS.find((f) => f.key === filter)?.label ?? '';

  return (
    <ScreenWrapper>
      <Stack.Screen options={{ title: 'Driver Management' }} />

      <FlatList
        data={filtered}
        keyExtractor={(d) => String(d.id)}
        contentContainerStyle={[styles.listContent, { paddingBottom: insets.bottom + Spacing.xl }]}
        ItemSeparatorComponent={() => <View style={{ height: Spacing.sm }} />}
        keyboardShouldPersistTaps="handled"
        refreshControl={
          <RefreshControl refreshing={loading && allDrivers.length > 0} onRefresh={handleRefresh} />
        }
        onEndReachedThreshold={0.4}
        onEndReached={() => {
          // Search results are paged by the server too — keep paging while searching.
          if (hasMore && !loadingMore) loadMore();
        }}
        ListHeaderComponent={
          <View style={styles.header}>
            {/* ── queue band ── */}
            <Pressable
              onPress={() => setFilter('review')}
              style={({ pressed }) => [
                styles.queue,
                { backgroundColor: colors.surfaceContainer, borderColor: colors.borderSubtle, opacity: pressed ? 0.9 : 1 },
              ]}
            >
              <View style={[styles.queueAccent, { backgroundColor: colors.primaryContainer }]} />
              <View style={styles.queueBody}>
                <Text style={[styles.queueKicker, { color: colors.onSurfaceVariant }]}>Waiting on you</Text>
                <View style={styles.queueNumbers}>
                  <QueueNumber value={pendingDocs} label="documents" colors={colors} />
                  <View style={[styles.queueDivider, { backgroundColor: colors.borderSubtle }]} />
                  <QueueNumber value={pendingApps} label="applications" colors={colors} />
                </View>
              </View>
              <Ionicons name="arrow-forward" size={18} color={colors.onSurfaceVariant} />
            </Pressable>

            {/* ── search ── */}
            <View style={[styles.searchWrap, { backgroundColor: colors.surfaceContainer, borderColor: colors.borderSubtle }]}>
              <Ionicons name="search-outline" size={18} color={colors.onSurfaceVariant} />
              <TextInput
                style={[styles.searchInput, { color: colors.onSurface }]}
                placeholder="Search drivers by name, phone, email or plate..."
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
              data={DRIVER_FILTERS}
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

            {!!error && <Text style={{ color: colors.error }}>{error}</Text>}
            {(loading || searchPending) && allDrivers.length === 0 && (
              <ActivityIndicator color={colors.primaryContainer} style={{ paddingVertical: Spacing.xl }} />
            )}
          </View>
        }
        ListEmptyComponent={
          !loading && !searchPending ? (
            <Text style={[styles.empty, { color: colors.onSurfaceVariant }]}>
              {query.trim()
                ? 'No drivers match your search.'
                : filter !== 'all'
                  ? hasMore || loadingMore
                    ? `No "${filterLabel}" drivers in the pages loaded so far.`
                    : `No drivers under "${filterLabel}".`
                  : 'No drivers found.'}
            </Text>
          ) : null
        }
        ListFooterComponent={
          <>
            {loadingMore && <ActivityIndicator color={colors.primaryContainer} style={{ paddingVertical: Spacing.md }} />}
            {allDrivers.length > 0 && (
              <Text style={[styles.countFooter, { color: colors.onSurfaceVariant }]}>
                {filter === 'all'
                  ? `Showing ${allDrivers.length} of ${totalCount}${query.trim() ? ' matches' : ''}`
                  : `${drivers.length} match in ${allDrivers.length} of ${totalCount} loaded`}
              </Text>
            )}
          </>
        }
        renderItem={({ item }) => (
          <DriverRow driver={item} colors={colors} onPress={() => setSelectedId(item.id)} />
        )}
      />

      <DriverReviewSheet
        driver={selected}
        visible={selectedId !== null}
        onClose={() => {
          setSelectedId(null);
          refreshStats(); // totals in the queue band may have changed
        }}
        onDriverPatched={patchDriver}
      />
    </ScreenWrapper>
  );
}

// ════════════════════════════════════════════════════════════════════════════

function QueueNumber({ value, label, colors }: { value: number | undefined; label: string; colors: Colors }) {
  const waiting = (value ?? 0) > 0;
  return (
    <View style={styles.queueNumber}>
      <Text style={[styles.queueValue, { color: waiting ? colors.primaryContainer : colors.onSurface }]}>
        {value === undefined ? '—' : fmtInt(value)}
      </Text>
      <Text style={[styles.queueLabel, { color: colors.onSurfaceVariant }]}>{label}</Text>
    </View>
  );
}

function toneColor(tone: DriverTone, colors: Colors): string {
  switch (tone) {
    case 'inactive': return colors.error;
    case 'review':   return colors.primaryContainer;
    case 'approved': return colors.success;
    default:         return colors.onSurfaceVariant;
  }
}

function DriverRow({ driver, colors, onPress }: { driver: ManagedDriver; colors: Colors; onPress: () => void }) {
  const tone = driverTone(driver);
  const edge = toneColor(tone, colors);
  const availability = availabilityLabel(driver);
  const docs = driver.pending_documents_count ?? 0;
  const apps = driver.pending_onboarding_submissions_count ?? 0;

  const meta = [
    driver.vehicle_type ? humanize(driver.vehicle_type) : 'No vehicle',
    `${driver.total_deliveries ?? 0} deliveries`,
    `★ ${driver.avg_rating ?? '—'}`,
  ].join(' · ');

  return (
    <Pressable
      onPress={onPress}
      style={({ pressed }) => [
        styles.row,
        { backgroundColor: colors.surfaceContainer, borderColor: colors.borderSubtle, opacity: pressed ? 0.85 : 1 },
      ]}
    >
      <View style={[styles.edge, { backgroundColor: edge }]} />

      <View style={[styles.avatar, { backgroundColor: withAlpha(edge, '22'), borderColor: availability === 'Offline' ? colors.borderSubtle : colors.success }]}>
        <Text style={[styles.avatarText, { color: colors.onSurface }]}>{driverInitials(driver)}</Text>
      </View>

      <View style={styles.rowMain}>
        <Text style={[styles.rowTitle, { color: colors.onSurface }]} numberOfLines={1}>{driverName(driver)}</Text>
        <Text style={[styles.rowMeta, { color: colors.onSurfaceVariant }]} numberOfLines={1}>{meta}</Text>
        <View style={styles.pills}>
          {!isApproved(driver) && <MiniPill label="Awaiting approval" color={colors.primaryContainer} />}
          {!isActive(driver) && <MiniPill label="Inactive" color={colors.error} />}
          <MiniPill label={availability} color={availability === 'Offline' ? colors.onSurfaceVariant : colors.success} />
        </View>
      </View>

      <View style={styles.rowEnd}>
        {docs > 0 && <Badge text={`${docs} doc${docs === 1 ? '' : 's'}`} color={colors.primaryContainer} />}
        {apps > 0 && <Badge text={`${apps} app${apps === 1 ? '' : 's'}`} color={colors.primaryContainer} />}
        <Ionicons name="chevron-forward" size={16} color={colors.onSurfaceVariant} />
      </View>
    </Pressable>
  );
}

function MiniPill({ label, color }: { label: string; color: string }) {
  return (
    <View style={[styles.miniPill, { backgroundColor: withAlpha(color, '22') }]}>
      <Text style={[styles.miniPillText, { color }]}>{label}</Text>
    </View>
  );
}

function Badge({ text, color }: { text: string; color: string }) {
  return (
    <View style={[styles.badge, { backgroundColor: color }]}>
      <Text style={styles.badgeText}>{text}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  listContent: { paddingHorizontal: Spacing.gutter, flexGrow: 1 },
  header: { gap: Spacing.sm, paddingBottom: Spacing.sm },

  queue: {
    flexDirection: 'row', alignItems: 'center', gap: Spacing.md,
    borderWidth: 1, borderRadius: Radius.lg, overflow: 'hidden', paddingRight: Spacing.md,
  },
  queueAccent: { width: 5, alignSelf: 'stretch' },
  queueBody: { flex: 1, paddingVertical: Spacing.md, gap: 6 },
  queueKicker: { fontFamily: FontFamily.body, fontSize: 12, fontWeight: '600' },
  queueNumbers: { flexDirection: 'row', alignItems: 'center', gap: Spacing.md },
  queueNumber: { gap: 0 },
  queueValue: { fontFamily: FontFamily.heading, fontSize: 34, fontWeight: '700', letterSpacing: -1 },
  queueLabel: { fontFamily: FontFamily.body, fontSize: 12 },
  queueDivider: { width: StyleSheet.hairlineWidth, alignSelf: 'stretch', marginVertical: 6 },

  searchWrap: {
    flexDirection: 'row', alignItems: 'center', gap: Spacing.xs,
    borderWidth: 1, borderRadius: Radius.full, paddingHorizontal: Spacing.md, height: 44,
  },
  searchInput: { flex: 1, fontFamily: FontFamily.body, fontSize: 13, height: '100%' },
  chipList: { flexGrow: 0, marginHorizontal: -Spacing.gutter },
  chipRow: { gap: 8, paddingHorizontal: Spacing.gutter },
  chip: { paddingVertical: 8, paddingHorizontal: 14, borderRadius: 16, borderWidth: 1 },
  chipText: { fontFamily: FontFamily.mono, fontSize: 12, fontWeight: '500', letterSpacing: 0.3 },

  empty: { fontFamily: FontFamily.body, fontSize: 13, textAlign: 'center', marginTop: Spacing.lg },
  countFooter: { fontFamily: FontFamily.mono, fontSize: 10, textAlign: 'center', paddingVertical: Spacing.sm, letterSpacing: 0.5 },

  row: {
    flexDirection: 'row', alignItems: 'center', gap: Spacing.sm,
    borderWidth: 1, borderRadius: Radius.lg, overflow: 'hidden', paddingRight: Spacing.sm,
  },
  edge: { width: 5, alignSelf: 'stretch' },
  avatar: {
    width: 42, height: 42, borderRadius: 21, borderWidth: 2,
    alignItems: 'center', justifyContent: 'center', marginVertical: Spacing.sm,
  },
  avatarText: { fontFamily: FontFamily.heading, fontSize: 14, fontWeight: '700' },
  rowMain: { flex: 1, gap: 3, paddingVertical: Spacing.sm },
  rowTitle: { fontFamily: FontFamily.heading, fontSize: 14, fontWeight: '700' },
  rowMeta: { fontFamily: FontFamily.body, fontSize: 12 },
  pills: { flexDirection: 'row', flexWrap: 'wrap', gap: 4, marginTop: 2 },
  miniPill: { paddingHorizontal: 8, paddingVertical: 2, borderRadius: Radius.full },
  miniPillText: { fontFamily: FontFamily.body, fontSize: 10, fontWeight: '700' },
  rowEnd: { alignItems: 'flex-end', gap: 4 },
  badge: { paddingHorizontal: 8, paddingVertical: 2, borderRadius: Radius.full },
  badgeText: { fontFamily: FontFamily.body, fontSize: 10, fontWeight: '700', color: '#FFFFFF' },
});
