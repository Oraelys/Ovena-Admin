/**
 * app/users/enforcement/index.tsx
 *
 * Enforcement hub — Users hub → 05. Four destinations:
 *
 *   Penalties       → /users/enforcement/penalties
 *   Suspensions     → /users/enforcement/suspensions
 *   Identity bans   → /users/enforcement/identity-bans
 *   Appeals         → /users/enforcement/appeals
 *
 * All four lists are fetched the moment this page is entered (the provider
 * in ./_layout.tsx mounts with it), so each tile shows live counts and the
 * sub-screens open with their data already there. Pull-to-refresh refetches
 * everything. A tile whose request failed says so instead of a count — the
 * other three are unaffected.
 *
 * Appeals waiting on an admin turn into a lava panel at the top, same idea
 * as the driver review queue on the Users hub.
 */

import { Ionicons } from '@expo/vector-icons';
import { router } from 'expo-router';
import React from 'react';
import { Pressable, RefreshControl, ScrollView, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { ScreenHeader } from '@/components/enforcement/ui';
import ScreenWrapper from '@/components/ScreenWrapper';
import { FontFamily, Radius, Spacing } from '@/constants/theme';
import { useEnforcement } from '@/context/EnforcementContext';
import { useTheme } from '@/context/ThemeContext';
import { EnforcementList } from '@/hooks/useEnforcementList';
import {
  isAppealPending,
  isClusterActive,
  isPenaltyActive,
  isSuspensionActive,
} from '@/utils/enforcement';
import { fmtInt, withAlpha } from '@/utils/format';

type Colors = ReturnType<typeof useTheme>['colors'];

export default function EnforcementHubScreen() {
  const { colors } = useTheme();
  const insets = useSafeAreaInsets();
  const { penalties, suspensions, bans, appeals, refreshAll } = useEnforcement();

  const refreshing = penalties.refreshing || suspensions.refreshing || bans.refreshing || appeals.refreshing;

  const activePenalties = penalties.items.filter(isPenaltyActive).length;
  const activeSuspensions = suspensions.items.filter(isSuspensionActive).length;
  const activeBans = bans.items.filter(isClusterActive).length;
  const pendingAppeals = appeals.items.filter(isAppealPending).length;

  const go = (path: string) => router.push(path as any);

  return (
    <ScreenWrapper>
      <ScreenHeader title="Penalties & Bans" subtitle="Strikes, suspensions, identity bans and appeals" />

      <ScrollView
        contentContainerStyle={[styles.content, { paddingBottom: insets.bottom + Spacing.xl }]}
        showsVerticalScrollIndicator={false}
        refreshControl={<RefreshControl refreshing={refreshing} onRefresh={refreshAll} />}
      >
        {appeals.loaded && pendingAppeals > 0 && (
          <Pressable
            onPress={() => go('/users/enforcement/appeals')}
            style={({ pressed }) => [
              styles.queuePanel,
              { backgroundColor: colors.primaryContainer, opacity: pressed ? 0.92 : 1 },
            ]}
          >
            <View style={styles.queueTop}>
              <Text style={[styles.queueKicker, { color: withAlpha(colors.onPrimaryContainer, 'CC') }]}>
                Waiting on you
              </Text>
              <Ionicons name="arrow-forward" size={20} color={colors.onPrimaryContainer} />
            </View>
            <Text style={[styles.queueTotal, { color: colors.onPrimaryContainer }]}>
              {fmtInt(pendingAppeals)}
              <Text style={styles.queueUnit}> appeal{pendingAppeals === 1 ? '' : 's'} to review</Text>
            </Text>
          </Pressable>
        )}

        <View style={[styles.list, { borderBottomColor: colors.borderSubtle }]}>
          <Tile
            icon="alert-circle-outline"
            title="Penalties"
            subtitle="Strikes against a user's profile — 3 / 6 active points auto-suspend"
            list={penalties}
            count={activePenalties}
            detail={`${fmtInt(penalties.items.length)} total`}
            onPress={() => go('/users/enforcement/penalties')}
            colors={colors}
          />
          <Tile
            icon="pause-circle-outline"
            title="Suspensions"
            subtitle="Profile, account-wide and business-wide suspensions"
            list={suspensions}
            count={activeSuspensions}
            detail={`${fmtInt(suspensions.items.length)} total`}
            onPress={() => go('/users/enforcement/suspensions')}
            colors={colors}
          />
          <Tile
            icon="ban-outline"
            title="Identity bans"
            subtitle="Linked accounts and denylisted phones, emails, BVNs and devices"
            list={bans}
            count={activeBans}
            detail={`${fmtInt(bans.items.length)} total`}
            onPress={() => go('/users/enforcement/identity-bans')}
            colors={colors}
          />
          <Tile
            icon="chatbubbles-outline"
            title="Appeals"
            subtitle="Review challenges to penalties and suspensions"
            list={appeals}
            count={pendingAppeals}
            detail="pending"
            onPress={() => go('/users/enforcement/appeals')}
            colors={colors}
          />
        </View>
      </ScrollView>
    </ScreenWrapper>
  );
}

function Tile<T>({
  icon, title, subtitle, list, count, detail, onPress, colors,
}: {
  icon: keyof typeof Ionicons.glyphMap;
  title: string;
  subtitle: string;
  list: EnforcementList<T>;
  count: number;
  detail: string;
  onPress: () => void;
  colors: Colors;
}) {
  const failed = !!list.error && !list.loaded;

  let big = '…';
  let small = 'Loading';
  let bigColor = colors.onSurface;
  if (failed) {
    big = '!';
    small = "Couldn't load";
    bigColor = colors.error;
  } else if (list.loaded) {
    big = fmtInt(count);
    small = detail;
    bigColor = count > 0 ? colors.primaryContainer : colors.onSurface;
  }

  return (
    <Pressable
      onPress={onPress}
      style={({ pressed }) => [
        styles.row,
        { borderTopColor: colors.borderSubtle, backgroundColor: pressed ? colors.surfaceContainer : 'transparent' },
      ]}
    >
      <View style={[styles.iconWrap, { backgroundColor: colors.surfaceContainer, borderColor: colors.borderSubtle }]}>
        <Ionicons name={icon} size={22} color={colors.onSurface} />
      </View>
      <View style={styles.rowBody}>
        <Text style={[styles.rowTitle, { color: colors.onSurface }]}>{title}</Text>
        <Text style={[styles.rowSubtitle, { color: colors.onSurfaceVariant }]} numberOfLines={2}>
          {failed ? list.error : subtitle}
        </Text>
      </View>
      <View style={styles.rowEnd}>
        <Text style={[styles.count, { color: bigColor }]}>{big}</Text>
        <Text style={[styles.countLabel, { color: failed ? colors.error : colors.onSurfaceVariant }]}>{small}</Text>
      </View>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  content: { paddingTop: Spacing.md },

  queuePanel: {
    marginHorizontal: Spacing.gutter, marginBottom: Spacing.md,
    borderRadius: Radius.lg, padding: Spacing.md, gap: 4,
  },
  queueTop: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  queueKicker: { fontFamily: FontFamily.body, fontSize: 12, fontWeight: '700' },
  queueTotal: { fontFamily: FontFamily.heading, fontSize: 40, fontWeight: '700', letterSpacing: -1.5 },
  queueUnit: { fontFamily: FontFamily.body, fontSize: 15, fontWeight: '600', letterSpacing: 0 },

  list: { borderBottomWidth: StyleSheet.hairlineWidth },
  row: {
    flexDirection: 'row', alignItems: 'center', gap: Spacing.md,
    paddingHorizontal: Spacing.gutter, paddingVertical: Spacing.lg, borderTopWidth: StyleSheet.hairlineWidth,
  },
  iconWrap: {
    width: 46, height: 46, borderRadius: 23, borderWidth: 1, alignItems: 'center', justifyContent: 'center',
  },
  rowBody: { flex: 1, gap: 3 },
  rowTitle: { fontFamily: FontFamily.heading, fontSize: 18, fontWeight: '700', letterSpacing: -0.3 },
  rowSubtitle: { fontFamily: FontFamily.body, fontSize: 12, lineHeight: 17 },
  rowEnd: { alignItems: 'flex-end', minWidth: 56 },
  count: { fontFamily: FontFamily.heading, fontSize: 28, fontWeight: '700', letterSpacing: -1 },
  countLabel: { fontFamily: FontFamily.body, fontSize: 11 },
});
