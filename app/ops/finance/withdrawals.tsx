/**
 * app/ops/finance/withdrawals.tsx
 *
 * Withdrawals — GET /api/admin/withdrawals/ (paged) and /{id}/ (detail).
 *
 * Payouts can now go through Paystack OR Korapay, so every row shows which
 * gateway carried it and the gateway-neutral transfer reference / code
 * (`provider_transfer_ref`, `provider_transfer_code` — older rows fall back
 * to their paystack_* fields, see utils/payments.ts).
 *
 *   - Filters: Provider and Status chips, built from the rows loaded so far.
 *     The endpoint documents no filter or search parameters, so these narrow
 *     what's loaded; scroll to load more.
 *   - Tap a row for every field. Opening a row also re-fetches that one
 *     withdrawal, so a transfer that's still processing shows its latest
 *     status and references.
 *   - Read-only: payouts are batched and sent by the backend.
 */

import React, { useEffect, useMemo, useState } from 'react';
import { FlatList, RefreshControl, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import {
  FilterChips,
  ListState,
  RecordRow,
  RecordSheet,
  ScreenHeader,
} from '@/components/enforcement/ui';
import ScreenWrapper from '@/components/ScreenWrapper';
import { RowSkeletons } from '@/components/tags/Skeletons';
import { FontFamily, Spacing } from '@/constants/theme';
import { useAuth } from '@/context/AuthContext';
import { useTheme } from '@/context/ThemeContext';
import { usePagedTagList } from '@/hooks/usePagedTagList';
import { fetchWithdrawal, fetchWithdrawalsPage } from '@/services/appDataApi';
import { Withdrawal } from '@/types/appData';
import { humanize } from '@/utils/drivers';
import {
  fmtDateTime,
  formatNgn,
  providerLabel,
  withdrawalProvider,
  withdrawalTransferCode,
  withdrawalTransferRef,
} from '@/utils/payments';

const userLabel = (w: Withdrawal) => w.user?.email || w.user?.phone_number || (w.user ? `User #${w.user.id}` : '');

export default function WithdrawalsScreen() {
  const { colors } = useTheme();
  const insets = useSafeAreaInsets();
  const { tokens } = useAuth();
  const list = usePagedTagList<Withdrawal>(fetchWithdrawalsPage, 'withdrawals');

  const [provider, setProvider] = useState('all');
  const [status, setStatus] = useState('all');
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [detail, setDetail] = useState<Withdrawal | null>(null);

  // Chip options come from what's loaded.
  const providers = useMemo(
    () => Array.from(new Set(list.items.map(withdrawalProvider).filter((p): p is string => !!p))).sort(),
    [list.items],
  );
  const statuses = useMemo(() => Array.from(new Set(list.items.map((w) => w.status))).sort(), [list.items]);

  const filtered = useMemo(
    () =>
      list.items.filter(
        (w) => (provider === 'all' || withdrawalProvider(w) === provider) && (status === 'all' || w.status === status),
      ),
    [list.items, provider, status],
  );

  const listItem = useMemo(() => list.items.find((w) => w.id === selectedId) ?? null, [list.items, selectedId]);

  // Fresh copy of the opened withdrawal (status / references can change while it's processing).
  const token = tokens?.accessToken;
  useEffect(() => {
    if (!selectedId || !token) return;
    let cancelled = false;
    fetchWithdrawal(selectedId, token)
      .then((w) => {
        if (!cancelled) setDetail(w);
      })
      .catch((err) => console.warn('[Withdrawals] ⚠️ detail fetch failed (showing the list row):', err instanceof Error ? err.message : err));
    return () => {
      cancelled = true;
    };
  }, [selectedId, token]);

  const current = detail && detail.id === selectedId ? detail : listItem;

  const record = useMemo(() => {
    if (!current) return null;
    const w = current;
    const rec: Record<string, unknown> = {
      provider: providerLabel(withdrawalProvider(w)),
      status: humanize(w.status),
      amount: formatNgn(w.amount_ngn),
      user: userLabel(w) || '—',
      batch_date: w.batch_date,
      transfer_reference: withdrawalTransferRef(w),
      transfer_code: withdrawalTransferCode(w),
      recipient_code: w.paystack_recipient_code ?? null,
      retries: `${w.retry_count} of ${w.max_retries}`,
      failure_reason: w.failure_reason,
      requested_at: fmtDateTime(w.requested_at),
      processed_at: fmtDateTime(w.processed_at),
      completed_at: fmtDateTime(w.completed_at),
      strategy: w.strategy,
      ledger_role: w.ledger_role,
      idempotency_key: w.idempotency_key,
      id: w.id,
    };
    return rec;
  }, [current]);

  const statusColor = (s: string) =>
    s === 'completed' ? colors.success : s === 'failed' ? colors.error : colors.primaryContainer;

  const showSkeleton = list.loading && list.items.length === 0;

  return (
    <ScreenWrapper>
      <ScreenHeader
        title="Withdrawals"
        subtitle={showSkeleton ? 'Loading…' : `${list.items.length} of ${list.count} loaded`}
      />

      <View style={{ height: Spacing.sm }} />
      <FilterChips<string>
        options={[
          { key: 'all', label: 'Any gateway' },
          ...providers.map((p) => ({ key: p, label: providerLabel(p), count: list.items.filter((w) => withdrawalProvider(w) === p).length })),
        ]}
        value={provider}
        onChange={setProvider}
      />
      <View style={{ height: Spacing.xs }} />
      <FilterChips<string>
        options={[
          { key: 'all', label: 'Any status' },
          ...statuses.map((s) => ({ key: s, label: humanize(s), count: list.items.filter((w) => w.status === s).length })),
        ]}
        value={status}
        onChange={setStatus}
      />

      <FlatList
        style={{ flex: 1 }}
        data={showSkeleton ? [] : filtered}
        keyExtractor={(w) => w.id}
        contentContainerStyle={[styles.listContent, { paddingBottom: insets.bottom + Spacing.xl }]}
        ItemSeparatorComponent={() => <View style={{ height: Spacing.sm }} />}
        refreshControl={<RefreshControl refreshing={false} onRefresh={list.refresh} />}
        onEndReachedThreshold={0.4}
        onEndReached={list.loadMore}
        ListHeaderComponent={
          showSkeleton ? (
            <RowSkeletons count={6} />
          ) : (
            <ListState
              loading={false}
              error={list.error}
              empty={!list.loading && filtered.length === 0}
              emptyText={
                list.items.length > 0
                  ? 'No loaded withdrawals match these filters — scroll down to load more.'
                  : 'No withdrawals yet.'
              }
              onRetry={list.refresh}
            />
          )
        }
        ListFooterComponent={
          list.loadingMore ? (
            <View style={{ marginTop: Spacing.sm }}>
              <RowSkeletons count={2} />
            </View>
          ) : list.items.length > 0 ? (
            <Text style={[styles.footer, { color: colors.onSurfaceVariant }]}>
              {list.items.length} of {list.count}{list.hasMore ? ' — scroll for more' : ''}
            </Text>
          ) : null
        }
        renderItem={({ item }) => {
          const prov = withdrawalProvider(item);
          const ref = withdrawalTransferRef(item);
          return (
            <RecordRow
              edge={statusColor(item.status)}
              title={formatNgn(item.amount_ngn)}
              subtitle={[userLabel(item), item.batch_date ? `Batch ${item.batch_date}` : '', ref ?? ''].filter(Boolean).join(' · ')}
              pills={[
                { label: humanize(item.status), color: statusColor(item.status) },
                ...(prov ? [{ label: providerLabel(prov), color: colors.onSurfaceVariant }] : []),
                ...(item.retry_count > 0 ? [{ label: `Retry ${item.retry_count}/${item.max_retries}`, color: colors.error }] : []),
              ]}
              onPress={() => {
                setDetail(null);
                setSelectedId(item.id);
              }}
            />
          );
        }}
      />

      <RecordSheet
        visible={current !== null}
        title={current ? formatNgn(current.amount_ngn) : ''}
        subtitle={current ? `${providerLabel(withdrawalProvider(current))} · ${humanize(current.status)}` : undefined}
        record={record}
        onClose={() => setSelectedId(null)}
      />
    </ScreenWrapper>
  );
}

const styles = StyleSheet.create({
  listContent: { paddingHorizontal: Spacing.gutter, paddingTop: Spacing.sm, flexGrow: 1 },
  footer: { fontFamily: FontFamily.body, fontSize: 11, textAlign: 'center', marginTop: Spacing.md },
});
