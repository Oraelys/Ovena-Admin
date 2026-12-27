/**
 * components/home/DashboardPanels.tsx
 *
 * Home dashboard, redesigned. One loud element, everything else quiet:
 *
 *   TodayHero          — the ONLY filled block (lava). Big revenue figure,
 *                        a bar showing how much of it is delivery fees /
 *                        commissions, and an order-completion bar.
 *   OrderPipelinePanel — live WS snapshot as ONE proportional bar (biggest
 *                        stage = darkest tint) + legend, then the three
 *                        problem counters (stuck / payment failures /
 *                        cancelled) that turn red when non-zero.
 *   FleetPanel         — riders busy / available / offline against the
 *                        whole fleet, plus restaurants online.
 *   AttentionPanel     — an inbox of things waiting on the admin; empty
 *                        rows drop to the bottom and fade.
 *   PlatformPanel      — users / drivers / restaurants as a quiet footer.
 *
 * Panels other than the hero are open sections separated by hairlines —
 * deliberately NOT boxed cards.
 *
 * ⚠️ ASSUMPTION (unverified): the hero treats delivery fees + restaurant
 * commissions as portions of today's revenue. If their sum ever exceeds
 * revenue (i.e. the assumption is wrong), the split bar is hidden and the
 * figures are shown as plain text instead.
 */

import { router } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import React from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';

import { SegmentedBar } from '@/components/home/SegmentedBar';
import { Skeleton } from '@/components/Skeleton';
import { FontFamily, Radius, Spacing } from '@/constants/theme';
import { useTheme } from '@/context/ThemeContext';
import { DashboardSnapshot } from '@/hooks/useAdminOrdersWebSocket';
import { ORDER_STATUS_LABEL } from '@/types/dashboard';
import { AdminDashboardStats } from '@/types/dashboardStats';
import {
  fmtInt,
  formatNgnCompact,
  parseAmount,
  splitNgn,
  withAlpha,
} from '@/utils/format';

type Colors = ReturnType<typeof useTheme>['colors'];

// ════════════════════════════════════════════════════════════════════════════
// Hero — today
// ════════════════════════════════════════════════════════════════════════════

export function TodayHero({
  stats,
  loading,
}: {
  stats: AdminDashboardStats | null;
  loading: boolean;
}) {
  const { colors } = useTheme();
  const fg = colors.onPrimaryContainer;
  const fgMuted = withAlpha(fg, 'B3');
  const track = withAlpha(fg, '33');

  if (loading) {
    return (
      <View style={[styles.hero, { backgroundColor: colors.primaryContainer }]}>
        <View style={[styles.heroPlaceholder, { width: 110, height: 12, backgroundColor: track }]} />
        <View style={[styles.heroPlaceholder, { width: 220, height: 40, backgroundColor: track }]} />
        <View style={[styles.heroPlaceholder, { height: 10, backgroundColor: track }]} />
      </View>
    );
  }

  const today = stats?.today;
  if (!today) return null; // old backend without the `today` section — see file header

  const revenue = parseAmount(today.total_revenue_ngn);
  const delivery = parseAmount(today.delivery_fees_earned_ngn);
  const commission = parseAmount(today.restaurant_commissions_earned_ngn);
  const rest = revenue - delivery - commission;
  const splitIsValid = revenue > 0 && rest >= 0; // false → assumption in header is wrong

  const { whole, fraction } = splitNgn(today.total_revenue_ngn);
  const completionPct =
    today.total_orders > 0 ? Math.round((today.completed_orders / today.total_orders) * 100) : null;

  return (
    <View style={[styles.hero, { backgroundColor: colors.primaryContainer }]}>
      <Text style={[styles.heroLabel, { color: fgMuted }]}>Revenue today</Text>

      <Text style={[styles.heroNumber, { color: fg }]} numberOfLines={1} adjustsFontSizeToFit>
        {whole}
        <Text style={[styles.heroFraction, { color: fgMuted }]}>{fraction}</Text>
      </Text>

      {splitIsValid && (
        <SegmentedBar
          height={10}
          total={revenue}
          trackColor={track}
          segments={[
            { key: 'delivery', value: delivery, color: fg },
            { key: 'commission', value: commission, color: withAlpha(fg, '8C') },
          ]}
        />
      )}

      <View style={styles.legendWrap}>
        <LegendItem color={fg} label="Delivery fees" value={formatNgnCompact(delivery)} labelColor={fgMuted} valueColor={fg} />
        <LegendItem color={withAlpha(fg, '8C')} label="Commissions" value={formatNgnCompact(commission)} labelColor={fgMuted} valueColor={fg} />
        {splitIsValid && (
          <LegendItem color={track} label="Rest" value={formatNgnCompact(rest)} labelColor={fgMuted} valueColor={fg} />
        )}
      </View>

      <View style={[styles.heroDivider, { backgroundColor: track }]} />

      {today.total_orders > 0 ? (
        <>
          <View style={styles.rowBetween}>
            <Text style={[styles.heroOrders, { color: fg }]}>
              {fmtInt(today.completed_orders)} of {fmtInt(today.total_orders)} orders completed
            </Text>
            {completionPct !== null && (
              <Text style={[styles.heroPct, { color: fg }]}>{completionPct}%</Text>
            )}
          </View>
          <SegmentedBar
            height={6}
            total={today.total_orders}
            trackColor={track}
            segments={[{ key: 'completed', value: today.completed_orders, color: fg }]}
          />
        </>
      ) : (
        <Text style={[styles.heroOrders, { color: fgMuted }]}>No orders yet today</Text>
      )}
    </View>
  );
}

// ════════════════════════════════════════════════════════════════════════════
// Order pipeline (live, from the WS snapshot)
// ════════════════════════════════════════════════════════════════════════════

const STAGE_ALPHAS = ['FF', 'CC', '99', '73', '4D', '33'];

export function OrderPipelinePanel({ dashboard }: { dashboard: DashboardSnapshot | null }) {
  const { colors } = useTheme();

  if (dashboard === null) {
    return (
      <Panel title="Order pipeline">
        <View style={[styles.barPlaceholder, { backgroundColor: colors.surfaceContainerHigh }]} />
        <Skeleton width={200} height={12} />
        <Skeleton width={160} height={12} />
      </Panel>
    );
  }

  // Biggest stage first → it gets the strongest tint, so the bar reads as a ranking.
  const stages = Object.entries(dashboard.active_by_status)
    .map(([status, count]) => ({ status, count }))
    .sort((a, b) => b.count - a.count)
    .map((s, i) => ({
      ...s,
      color: withAlpha(colors.primaryContainer, STAGE_ALPHAS[Math.min(i, STAGE_ALPHAS.length - 1)]),
    }));
  const totalActive = stages.reduce((sum, s) => sum + s.count, 0);

  const issues = [
    { key: 'stuck', label: 'Stuck', value: dashboard.stuck_orders_count },
    { key: 'payment', label: 'Payment failures', value: dashboard.payment_failure_count },
    { key: 'cancelled', label: 'Cancelled today', value: dashboard.cancelled_today_count },
  ];

  return (
    <Panel title="Order pipeline" meta={`${fmtInt(totalActive)} active`}>
      {totalActive > 0 ? (
        <>
          <SegmentedBar
            height={12}
            trackColor={colors.surfaceContainerHigh}
            segments={stages.map((s) => ({ key: s.status, value: s.count, color: s.color }))}
          />
          <View style={styles.legendWrap}>
            {stages.map((s) => (
              <LegendItem
                key={s.status}
                color={s.color}
                label={ORDER_STATUS_LABEL[s.status] ?? s.status}
                value={fmtInt(s.count)}
                labelColor={colors.onSurfaceVariant}
                valueColor={colors.onSurface}
              />
            ))}
          </View>
        </>
      ) : (
        <Text style={[styles.mutedLine, { color: colors.onSurfaceVariant }]}>No active orders right now.</Text>
      )}

      <View style={styles.issueRow}>
        {issues.map((it, i) => (
          <View
            key={it.key}
            style={[
              styles.issueCell,
              i > 0 && { borderLeftWidth: StyleSheet.hairlineWidth, borderLeftColor: colors.borderSubtle },
            ]}
          >
            <Text style={[styles.issueValue, { color: it.value > 0 ? colors.error : colors.onSurface }]}>
              {fmtInt(it.value)}
            </Text>
            <Text style={[styles.issueLabel, { color: colors.onSurfaceVariant }]} numberOfLines={1}>
              {it.label}
            </Text>
          </View>
        ))}
      </View>
    </Panel>
  );
}

// ════════════════════════════════════════════════════════════════════════════
// Fleet
// ════════════════════════════════════════════════════════════════════════════

export function FleetPanel({ stats }: { stats: AdminDashboardStats | null }) {
  const { colors } = useTheme();
  const r = stats?.realtime;
  if (!r) return null;

  const fleetSize = Math.max(stats?.employees?.drivers ?? 0, r.active_riders);
  const offline = Math.max(0, fleetSize - r.active_riders);

  return (
    <Panel title="Riders" meta={`${fmtInt(r.active_riders)} of ${fmtInt(fleetSize)} online`}>
      <SegmentedBar
        height={12}
        total={fleetSize}
        trackColor={colors.surfaceContainerHigh}
        segments={[
          { key: 'busy', value: r.busy_riders, color: colors.primaryContainer },
          { key: 'available', value: r.available_riders, color: colors.success },
        ]}
      />
      <View style={styles.legendWrap}>
        <LegendItem color={colors.primaryContainer} label="Busy" value={fmtInt(r.busy_riders)} labelColor={colors.onSurfaceVariant} valueColor={colors.onSurface} />
        <LegendItem color={colors.success} label="Available" value={fmtInt(r.available_riders)} labelColor={colors.onSurfaceVariant} valueColor={colors.onSurface} />
        <LegendItem color={colors.surfaceContainerHigh} label="Offline" value={fmtInt(offline)} labelColor={colors.onSurfaceVariant} valueColor={colors.onSurface} />
      </View>

      <View style={[styles.rowBetween, styles.inlineStat, { borderTopColor: colors.borderSubtle }]}>
        <Text style={[styles.inlineStatLabel, { color: colors.onSurfaceVariant }]}>Restaurants online</Text>
        <Text style={[styles.inlineStatValue, { color: colors.onSurface }]}>{fmtInt(r.online_restaurants)}</Text>
      </View>
    </Panel>
  );
}

// ════════════════════════════════════════════════════════════════════════════
// Needs attention
// ════════════════════════════════════════════════════════════════════════════

interface AttentionItem {
  id: string;
  icon: keyof typeof Ionicons.glyphMap;
  label: string;
  sub?: string;
  count: number;
  onPress?: () => void; // not wired yet — add routes here when those screens exist
}

function buildAttentionItems(s: AdminDashboardStats): AttentionItem[] {
  const items: AttentionItem[] = [];

  if (s.withdrawals) {
    const amount = s.withdrawals.pending_or_processing_amount_ngn;
    items.push({
      id: 'withdrawals',
      icon: 'wallet-outline',
      label: 'Withdrawals to process',
      sub:
        s.withdrawals.pending_or_processing_count > 0 && amount
          ? `${formatNgnCompact(amount)} waiting`
          : undefined,
      count: s.withdrawals.pending_or_processing_count,
      onPress: () => router.push('/ops/finance/withdrawals' as any),
    });
  }
  if (s.drivers) {
    items.push(
      {
        id: 'onboarding',
        icon: 'person-add-outline',
        label: 'Driver applications to review',
        count: s.drivers.pending_onboarding_submissions,
      },
      {
        id: 'documents',
        icon: 'document-text-outline',
        label: 'Driver documents to review',
        count: s.drivers.pending_documents,
      },
    );
  }
  if (s.referrals) {
    items.push({
      id: 'referrals',
      icon: 'gift-outline',
      label: 'Referral payouts due',
      count: s.referrals.eligible_users_for_payout,
    });
  }

  // Open items first, empty ones sink; sort is stable so original order holds within each group.
  return items.sort((a, b) => Number(b.count > 0) - Number(a.count > 0));
}

export function AttentionPanel({ stats }: { stats: AdminDashboardStats | null }) {
  const { colors } = useTheme();
  if (!stats) return null;

  const items = buildAttentionItems(stats);
  if (items.length === 0) return null;
  const open = items.filter((i) => i.count > 0).length;

  return (
    <Panel title="Needs attention" meta={open > 0 ? `${open} open` : undefined}>
      {open === 0 ? (
        <Text style={[styles.mutedLine, { color: colors.onSurfaceVariant }]}>
          Nothing is waiting on you right now.
        </Text>
      ) : (
        items.map((item) => <AttentionRow key={item.id} item={item} colors={colors} />)
      )}
    </Panel>
  );
}

function AttentionRow({ item, colors }: { item: AttentionItem; colors: Colors }) {
  const active = item.count > 0;
  const accent = active ? colors.primaryContainer : colors.onSurfaceVariant;

  const content = (
    <View style={[styles.attnRow, !active && { opacity: 0.5 }]}>
      <View style={[styles.attnIcon, { backgroundColor: withAlpha(accent, '22') }]}>
        <Ionicons name={item.icon} size={16} color={accent} />
      </View>
      <View style={styles.attnText}>
        <Text style={[styles.attnLabel, { color: colors.onSurface }]} numberOfLines={1}>
          {item.label}
        </Text>
        {!!item.sub && (
          <Text style={[styles.attnSub, { color: colors.onSurfaceVariant }]}>{item.sub}</Text>
        )}
      </View>
      <Text style={[styles.attnCount, { color: accent }]}>{fmtInt(item.count)}</Text>
    </View>
  );

  return item.onPress ? <Pressable onPress={item.onPress}>{content}</Pressable> : content;
}

// ════════════════════════════════════════════════════════════════════════════
// Platform footer
// ════════════════════════════════════════════════════════════════════════════

export function PlatformPanel({ stats }: { stats: AdminDashboardStats | null }) {
  const { colors } = useTheme();
  if (!stats) return null;

  const cells = [
    stats.users && {
      key: 'users',
      value: fmtInt(stats.users.total),
      label: 'Users',
      sub: `${fmtInt(stats.users.active)} active`,
    },
    stats.employees && {
      key: 'drivers',
      value: fmtInt(stats.employees.drivers),
      label: 'Drivers',
    },
    stats.employees && {
      key: 'restaurants',
      value: fmtInt(stats.employees.businesses),
      label: 'Restaurants',
    },
  ].filter(Boolean) as { key: string; value: string; label: string; sub?: string }[];

  if (cells.length === 0) return null;

  return (
    <Panel title="Platform">
      <View style={styles.issueRow}>
        {cells.map((c, i) => (
          <View
            key={c.key}
            style={[
              styles.issueCell,
              i > 0 && { borderLeftWidth: StyleSheet.hairlineWidth, borderLeftColor: colors.borderSubtle },
            ]}
          >
            <Text style={[styles.issueValue, { color: colors.onSurface }]}>{c.value}</Text>
            <Text style={[styles.issueLabel, { color: colors.onSurfaceVariant }]}>{c.label}</Text>
            {!!c.sub && <Text style={[styles.issueSub, { color: colors.onSurfaceVariant }]}>{c.sub}</Text>}
          </View>
        ))}
      </View>
    </Panel>
  );
}

// ════════════════════════════════════════════════════════════════════════════
// Shared pieces
// ════════════════════════════════════════════════════════════════════════════

function Panel({
  title,
  meta,
  children,
}: {
  title: string;
  meta?: string;
  children: React.ReactNode;
}) {
  const { colors } = useTheme();
  return (
    <View style={[styles.panel, { borderTopColor: colors.borderSubtle }]}>
      <View style={styles.rowBetween}>
        <Text style={[styles.panelTitle, { color: colors.onSurface }]}>{title}</Text>
        {!!meta && <Text style={[styles.panelMeta, { color: colors.onSurfaceVariant }]}>{meta}</Text>}
      </View>
      {children}
    </View>
  );
}

function LegendItem({
  color,
  label,
  value,
  labelColor,
  valueColor,
}: {
  color: string;
  label: string;
  value: string;
  labelColor: string;
  valueColor: string;
}) {
  return (
    <View style={styles.legendItem}>
      <View style={[styles.dot, { backgroundColor: color }]} />
      <Text style={[styles.legendLabel, { color: labelColor }]}>{label}</Text>
      <Text style={[styles.legendValue, { color: valueColor }]}>{value}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  // hero
  hero: {
    marginHorizontal: Spacing.gutter,
    borderRadius: Radius.lg,
    padding: Spacing.md,
    gap: Spacing.sm,
  },
  heroPlaceholder: { borderRadius: 6 },
  heroLabel: { fontFamily: FontFamily.body, fontSize: 13, fontWeight: '600' },
  heroNumber: { fontFamily: FontFamily.heading, fontSize: 42, fontWeight: '700', letterSpacing: -1.2 },
  heroFraction: { fontSize: 20, fontWeight: '600', letterSpacing: 0 },
  heroDivider: { height: StyleSheet.hairlineWidth, marginVertical: Spacing.xs },
  heroOrders: { fontFamily: FontFamily.body, fontSize: 13, fontWeight: '600' },
  heroPct: { fontFamily: FontFamily.heading, fontSize: 16, fontWeight: '700' },

  // panels
  panel: {
    borderTopWidth: StyleSheet.hairlineWidth,
    paddingHorizontal: Spacing.gutter,
    paddingVertical: Spacing.md,
    gap: Spacing.sm,
  },
  panelTitle: { fontFamily: FontFamily.heading, fontSize: 15, fontWeight: '700' },
  panelMeta: { fontFamily: FontFamily.body, fontSize: 12 },
  rowBetween: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: Spacing.sm },
  mutedLine: { fontFamily: FontFamily.body, fontSize: 13 },
  barPlaceholder: { height: 12, borderRadius: 6 },

  // legend
  legendWrap: { flexDirection: 'row', flexWrap: 'wrap', columnGap: Spacing.md, rowGap: 6 },
  legendItem: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  dot: { width: 8, height: 8, borderRadius: 4 },
  legendLabel: { fontFamily: FontFamily.body, fontSize: 12 },
  legendValue: { fontFamily: FontFamily.body, fontSize: 12, fontWeight: '700' },

  // issue / platform columns
  issueRow: { flexDirection: 'row', marginTop: Spacing.xs },
  issueCell: { flex: 1, paddingHorizontal: Spacing.sm, gap: 2 },
  issueValue: { fontFamily: FontFamily.heading, fontSize: 24, fontWeight: '700', letterSpacing: -0.5 },
  issueLabel: { fontFamily: FontFamily.body, fontSize: 11 },
  issueSub: { fontFamily: FontFamily.body, fontSize: 10, opacity: 0.8 },

  // fleet inline stat
  inlineStat: { borderTopWidth: StyleSheet.hairlineWidth, paddingTop: Spacing.sm, marginTop: Spacing.xs },
  inlineStatLabel: { fontFamily: FontFamily.body, fontSize: 13 },
  inlineStatValue: { fontFamily: FontFamily.heading, fontSize: 18, fontWeight: '700' },

  // attention rows
  attnRow: { flexDirection: 'row', alignItems: 'center', gap: Spacing.sm, paddingVertical: 6 },
  attnIcon: { width: 32, height: 32, borderRadius: 16, alignItems: 'center', justifyContent: 'center' },
  attnText: { flex: 1, gap: 1 },
  attnLabel: { fontFamily: FontFamily.body, fontSize: 14, fontWeight: '600' },
  attnSub: { fontFamily: FontFamily.body, fontSize: 11 },
  attnCount: { fontFamily: FontFamily.heading, fontSize: 20, fontWeight: '700' },
});