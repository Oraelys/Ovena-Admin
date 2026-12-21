/**
 * app/users/enforcement/identity-bans.tsx
 *
 * Identity bans — GET /api/admin/identity-bans/ (BanClusters with their
 * linked IdentityBans), POST to ban, POST …/{cluster_id}/lift/.
 *
 * A BanCluster is the unit you lift: lifting it also lifts every linked
 * IdentityBan AND all linked suspensions, so the confirm step says so and
 * the suspensions list is refreshed afterwards. Because the cluster's shape
 * isn't confirmed, each row shows generic pills (status, level, and a count
 * for every list the backend nests inside it — linked bans, users …) and
 * the row sheet lists every field.
 */

import React, { useCallback, useMemo, useState } from 'react';
import { FlatList, RefreshControl, StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { IssueIdentityBanModal } from '@/components/enforcement/IssueModals';
import {
  ConfirmBar,
  FilterChips,
  ListState,
  RecordRow,
  RecordSheet,
  ScreenHeader,
  SearchBox,
  SecondaryButton,
} from '@/components/enforcement/ui';
import ScreenWrapper from '@/components/ScreenWrapper';
import { Toast } from '@/components/support/Toast';
import { Spacing } from '@/constants/theme';
import { useEnforcement } from '@/context/EnforcementContext';
import { useTheme } from '@/context/ThemeContext';
import { useEnforcementAction } from '@/hooks/useEnforcementAction';
import { useToast } from '@/hooks/useToast';
import { liftIdentityBan } from '@/services/actionsApi';
import { BanCluster } from '@/types/enforcement';
import { humanize } from '@/utils/drivers';
import { fmtDate, isClusterActive } from '@/utils/enforcement';

type Filter = 'active' | 'lifted' | 'all';

/** "3 Linked bans" style pills for every non-empty list nested in the cluster. */
function nestedCounts(c: BanCluster): { label: string; n: number }[] {
  return Object.entries(c)
    .filter(([, v]) => Array.isArray(v) && v.length > 0)
    .map(([k, v]) => ({ label: humanize(k), n: (v as unknown[]).length }))
    .slice(0, 3);
}

export default function IdentityBansScreen() {
  const { colors } = useTheme();
  const insets = useSafeAreaInsets();
  const { bans, refreshAfter } = useEnforcement();
  const { items, loading, refreshing, error, refresh } = bans;
  const { show, toastProps } = useToast();
  const action = useEnforcementAction();

  const [filter, setFilter] = useState<Filter>('active');
  const [query, setQuery] = useState('');
  const [issueOpen, setIssueOpen] = useState(false);
  const [selectedId, setSelectedId] = useState<number | null>(null);
  const [confirming, setConfirming] = useState(false);

  const sorted = useMemo(() => [...items].sort((a, b) => Number(b.id) - Number(a.id)), [items]);
  const activeCount = useMemo(() => sorted.filter(isClusterActive).length, [sorted]);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    return sorted.filter((c) => {
      const active = isClusterActive(c);
      if (filter === 'active' && !active) return false;
      if (filter === 'lifted' && active) return false;
      if (!q) return true;
      // Search the cluster's own text fields only — nested identifiers are
      // personal data and stay out of the haystack.
      const hay = [c.id, c.reason, c.level].filter((v) => v !== null && v !== undefined).join(' ').toLowerCase();
      return hay.includes(q);
    });
  }, [sorted, filter, query]);

  const selected = useMemo(() => items.find((c) => c.id === selectedId) ?? null, [items, selectedId]);

  const closeSheet = useCallback(() => {
    setSelectedId(null);
    setConfirming(false);
    action.clearError();
  }, [action]);

  const doLift = async () => {
    if (!selected) return;
    const res = await action.run((t) => liftIdentityBan(selected.id, t), 'Could not lift the ban.');
    if (!res) return;
    closeSheet();
    show('Ban lifted');
    refreshAfter('ban');
  };

  return (
    <ScreenWrapper>
      <ScreenHeader
        title="Identity bans"
        subtitle={`${activeCount} active · ${sorted.length} total`}
        actionLabel="Ban"
        actionIcon="ban-outline"
        onAction={() => setIssueOpen(true)}
      />

      <View style={styles.controls}>
        <SearchBox value={query} onChangeText={setQuery} placeholder="Search by cluster ID or reason…" />
      </View>
      <FilterChips<Filter>
        options={[
          { key: 'active', label: 'Active', count: activeCount },
          { key: 'lifted', label: 'Lifted / expired', count: sorted.length - activeCount },
          { key: 'all', label: 'All', count: sorted.length },
        ]}
        value={filter}
        onChange={setFilter}
      />

      <FlatList
        style={{ flex: 1 }}
        data={filtered}
        keyExtractor={(c) => String(c.id)}
        contentContainerStyle={[styles.listContent, { paddingBottom: insets.bottom + Spacing.xl }]}
        ItemSeparatorComponent={() => <View style={{ height: Spacing.sm }} />}
        keyboardShouldPersistTaps="handled"
        refreshControl={<RefreshControl refreshing={refreshing} onRefresh={refresh} />}
        ListHeaderComponent={
          <ListState
            loading={loading && items.length === 0}
            error={error}
            empty={!loading && filtered.length === 0}
            emptyText={
              query.trim() || filter !== 'all' ? 'No bans match this view.' : 'No identity bans have been issued.'
            }
            onRetry={refresh}
          />
        }
        renderItem={({ item }) => {
          const active = isClusterActive(item);
          const until = fmtDate(item.expires_at);
          return (
            <RecordRow
              edge={active ? colors.error : colors.onSurfaceVariant}
              title={`Ban cluster #${item.id}`}
              subtitle={typeof item.reason === 'string' ? item.reason : undefined}
              pills={[
                { label: active ? 'Active' : 'Lifted', color: active ? colors.error : colors.onSurfaceVariant },
                ...(item.level ? [{ label: humanize(String(item.level)), color: colors.primaryContainer }] : []),
                ...nestedCounts(item).map((c) => ({ label: `${c.n} ${c.label}`, color: colors.onSurfaceVariant })),
                ...(until && active ? [{ label: `Until ${until}`, color: colors.onSurfaceVariant }] : []),
              ]}
              onPress={() => setSelectedId(item.id)}
            />
          );
        }}
      />

      <RecordSheet
        visible={selected !== null}
        title={selected ? `Ban cluster #${selected.id}` : ''}
        subtitle={selected && typeof selected.reason === 'string' ? selected.reason : undefined}
        record={selected}
        onClose={closeSheet}
        actions={
          selected && isClusterActive(selected) ? (
            confirming ? (
              <ConfirmBar
                message="Lift this whole ban? Its identity bans and every suspension linked to it are lifted too."
                confirmLabel="Lift ban"
                danger
                busy={action.busy}
                error={action.error}
                onConfirm={doLift}
                onCancel={() => { setConfirming(false); action.clearError(); }}
              />
            ) : (
              <SecondaryButton label="Lift ban" icon="lock-open-outline" onPress={() => setConfirming(true)} flex />
            )
          ) : undefined
        }
      />

      <IssueIdentityBanModal
        visible={issueOpen}
        onClose={() => setIssueOpen(false)}
        onIssued={() => {
          setIssueOpen(false);
          show('Identities banned');
          refreshAfter('ban');
        }}
      />

      <Toast {...toastProps} />
    </ScreenWrapper>
  );
}

const styles = StyleSheet.create({
  controls: { paddingHorizontal: Spacing.gutter, paddingTop: Spacing.sm, paddingBottom: Spacing.xs },
  listContent: { paddingHorizontal: Spacing.gutter, paddingTop: Spacing.sm, flexGrow: 1 },
});
