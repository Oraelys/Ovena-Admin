/**
 * app/(tabs)/users.tsx
 *
 * Users tab — now a HUB, not a list. Five destinations, in this order:
 *
 *   01  Support Hub         → /users/support
 *   02  All Users           → /users/list       (the old Users tab list, moved)
 *   03  Businesses          → /users/businesses (every restaurant; tap one for its page)
 *   04  Driver Management   → /users/drivers    (document review + approvals)
 *   05  Penalties & Bans    → /users/enforcement (penalties, suspensions, identity bans, appeals)
 *
 * Design: a numbered editorial index instead of the Ops tab's stack of
 * icon cards — big faded numerals, hairline rules, and one loud element:
 * row 04 turns into a lava panel with the live review total when drivers
 * have documents or applications waiting, and falls back to a quiet row
 * ("all caught up") when nothing is.
 *
 * Live numbers come from the dashboard stats (hooks/useDashboardStats —
 * polls every 30s while this tab is focused; pull-to-refresh also
 * re-fetches): total users, total businesses and the drivers' pending
 * documents / applications. If the stats haven't loaded, the rows simply omit them.
 */

import React from 'react';
import { Pressable, RefreshControl, ScrollView, StyleSheet, Text, View } from 'react-native';
import { router } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import ScreenWrapper from '@/components/ScreenWrapper';
import { FontFamily, Radius, Spacing } from '@/constants/theme';
import { useTheme } from '@/context/ThemeContext';
import { useDashboardStats } from '@/hooks/useDashboardStats';
import { fmtInt, withAlpha } from '@/utils/format';

type Colors = ReturnType<typeof useTheme>['colors'];

export default function UsersHubScreen() {
  const { colors } = useTheme();
  const insets = useSafeAreaInsets();
  const { stats, refreshing, refresh } = useDashboardStats();

  const totalUsers = stats?.users?.total;
  const totalBusinesses = stats?.employees?.businesses;
  const pendingDocs = stats?.drivers?.pending_documents ?? 0;
  const pendingApps = stats?.drivers?.pending_onboarding_submissions ?? 0;
  const waiting = pendingDocs + pendingApps;

  return (
    <ScreenWrapper noPadding>
      <View
        style={[
          styles.topBar,
          { paddingTop: insets.top, backgroundColor: colors.surfaceContainerLowest, borderBottomColor: colors.border },
        ]}
      >
        <Text style={[styles.topBarTitle, { color: colors.primaryContainer }]}>Users</Text>
      </View>

      <ScrollView
        contentContainerStyle={[styles.content, { paddingBottom: insets.bottom + Spacing.xl }]}
        showsVerticalScrollIndicator={false}
        refreshControl={<RefreshControl refreshing={refreshing} onRefresh={refresh} />}
      >
        <Text style={[styles.intro, { color: colors.onSurfaceVariant }]}>
          People, support conversations, rider approvals and enforcement.
        </Text>

        <View style={[styles.list, { borderBottomColor: colors.borderSubtle }]}>
          <IndexRow
            number="01"
            title="Support Hub"
            subtitle="Conversations from customers, riders and restaurants"
            onPress={() => router.push('/users/support' as any)}
            colors={colors}
          />
          <IndexRow
            number="02"
            title="All Users"
            subtitle={
              totalUsers !== undefined
                ? `${fmtInt(totalUsers)} accounts · search and filter by role`
                : 'Search and filter every account by role'
            }
            onPress={() => router.push('/users/list' as any)}
            colors={colors}
          />
          <IndexRow
            number="03"
            title="Businesses"
            subtitle={
              totalBusinesses !== undefined
                ? `${fmtInt(totalBusinesses)} restaurants · onboarding, commission and status`
                : 'Every restaurant — onboarding, commission and status'
            }
            onPress={() => router.push('/users/businesses' as any)}
            colors={colors}
          />
        </View>

        {waiting > 0 ? (
          <Pressable
            onPress={() => router.push('/users/drivers' as any)}
            style={({ pressed }) => [
              styles.queuePanel,
              { backgroundColor: colors.primaryContainer, opacity: pressed ? 0.92 : 1 },
            ]}
          >
            <View style={styles.queueTop}>
              <Text style={[styles.queueNumeral, { color: withAlpha(colors.onPrimaryContainer, '99') }]}>04</Text>
              <Ionicons name="arrow-forward" size={20} color={colors.onPrimaryContainer} />
            </View>
            <Text style={[styles.queueTitle, { color: colors.onPrimaryContainer }]}>Driver Management</Text>
            <Text style={[styles.queueTotal, { color: colors.onPrimaryContainer }]}>
              {fmtInt(waiting)}
              <Text style={styles.queueTotalUnit}> waiting for review</Text>
            </Text>
            <View style={styles.queueChips}>
              <QueueChip label={`${fmtInt(pendingDocs)} documents`} color={colors.onPrimaryContainer} />
              <QueueChip label={`${fmtInt(pendingApps)} applications`} color={colors.onPrimaryContainer} />
            </View>
          </Pressable>
        ) : (
          <View style={[styles.list, { borderBottomColor: colors.borderSubtle, marginTop: Spacing.lg }]}>
            <IndexRow
              number="04"
              title="Driver Management"
              subtitle={stats ? 'All caught up — nothing is waiting for review' : 'Review documents, approve riders, manage accounts'}
              onPress={() => router.push('/users/drivers' as any)}
              colors={colors}
            />
          </View>
        )}

        <View style={[styles.list, { borderBottomColor: colors.borderSubtle, marginTop: Spacing.lg }]}>
          <IndexRow
            number="05"
            title="Penalties & Bans"
            subtitle="Penalties, suspensions, identity bans and appeals"
            onPress={() => router.push('/users/enforcement' as any)}
            colors={colors}
          />
        </View>
      </ScrollView>
    </ScreenWrapper>
  );
}

function IndexRow({
  number, title, subtitle, onPress, colors,
}: {
  number: string;
  title: string;
  subtitle: string;
  onPress: () => void;
  colors: Colors;
}) {
  return (
    <Pressable
      onPress={onPress}
      style={({ pressed }) => [
        styles.row,
        { borderTopColor: colors.borderSubtle, backgroundColor: pressed ? colors.surfaceContainer : 'transparent' },
      ]}
    >
      <Text style={[styles.numeral, { color: withAlpha(colors.onSurfaceVariant, '66') }]}>{number}</Text>
      <View style={styles.rowBody}>
        <Text style={[styles.rowTitle, { color: colors.onSurface }]}>{title}</Text>
        <Text style={[styles.rowSubtitle, { color: colors.onSurfaceVariant }]} numberOfLines={2}>
          {subtitle}
        </Text>
      </View>
      <Ionicons name="arrow-forward" size={18} color={colors.onSurfaceVariant} />
    </Pressable>
  );
}

function QueueChip({ label, color }: { label: string; color: string }) {
  return (
    <View style={[styles.queueChip, { backgroundColor: withAlpha(color, '26') }]}>
      <Text style={[styles.queueChipText, { color }]}>{label}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  topBar: {
    minHeight: 64, justifyContent: 'flex-end', paddingHorizontal: Spacing.gutter,
    paddingBottom: Spacing.sm, borderBottomWidth: 1,
  },
  topBarTitle: { fontFamily: FontFamily.heading, fontSize: 24, fontWeight: '700', letterSpacing: -0.4 },
  content: { paddingTop: Spacing.md },
  intro: { fontFamily: FontFamily.body, fontSize: 13, paddingHorizontal: Spacing.gutter, marginBottom: Spacing.md },

  list: { borderBottomWidth: StyleSheet.hairlineWidth },
  row: {
    flexDirection: 'row', alignItems: 'center', gap: Spacing.md,
    paddingHorizontal: Spacing.gutter, paddingVertical: Spacing.lg,
    borderTopWidth: StyleSheet.hairlineWidth,
  },
  numeral: { width: 52, fontFamily: FontFamily.heading, fontSize: 38, fontWeight: '700', letterSpacing: -1.5 },
  rowBody: { flex: 1, gap: 3 },
  rowTitle: { fontFamily: FontFamily.heading, fontSize: 20, fontWeight: '700', letterSpacing: -0.3 },
  rowSubtitle: { fontFamily: FontFamily.body, fontSize: 13, lineHeight: 18 },

  queuePanel: {
    marginHorizontal: Spacing.gutter, marginTop: Spacing.lg,
    borderRadius: Radius.lg, padding: Spacing.md, gap: 6,
  },
  queueTop: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  queueNumeral: { fontFamily: FontFamily.heading, fontSize: 38, fontWeight: '700', letterSpacing: -1.5 },
  queueTitle: { fontFamily: FontFamily.heading, fontSize: 20, fontWeight: '700', letterSpacing: -0.3 },
  queueTotal: { fontFamily: FontFamily.heading, fontSize: 44, fontWeight: '700', letterSpacing: -1.5 },
  queueTotalUnit: { fontFamily: FontFamily.body, fontSize: 15, fontWeight: '600', letterSpacing: 0 },
  queueChips: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginTop: 4 },
  queueChip: { paddingHorizontal: 10, paddingVertical: 4, borderRadius: Radius.full },
  queueChipText: { fontFamily: FontFamily.body, fontSize: 12, fontWeight: '700' },
});