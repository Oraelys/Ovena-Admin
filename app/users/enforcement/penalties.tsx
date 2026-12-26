/**
 * app/users/enforcement/penalties.tsx
 *
 * Penalties — GET /api/admin/penalties/, POST to issue, POST …/{id}/void/.
 *
 * The list comes from the shared EnforcementContext (already fetched when
 * the section was entered), so it opens instantly. Filter chips run over the
 * loaded rows. Search: a NUMBER is a user ID and goes to the server
 * (GET …/penalties/?user_id=), so it finds penalties even if they weren't
 * loaded; other text matches reason / role / category over the loaded rows. Tap a row for every field the backend sent plus
 * the Void action (active penalties only; two taps — Void, then confirm).
 * "Issue" opens the penalty form. Issuing or voiding can change a
 * suspension on the server (3 / 6 active points), so both lists refresh.
 */

import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { FlatList, RefreshControl, StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { IssuePenaltyModal } from '@/components/enforcement/IssueModals';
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
import { voidPenalty } from '@/services/actionsApi';
import { Penalty } from '@/types/enforcement';
import { humanize } from '@/utils/drivers';
import {
  businessIdOf,
  fmtDate,
  isPenaltyActive,
  refLabel,
  userIdOf,
} from '@/utils/enforcement';

type Filter = 'active' | 'voided' | 'all';

function pointsLabel(p: Penalty): string {
  const n = Number(p.points);
  return Number.isFinite(n) ? `${n} pt${n === 1 ? '' : 's'}` : 'Penalty';
}

function subtitleOf(p: Penalty): string {
  const uid = userIdOf(p);
  const parts = [
    uid !== null || p.user ? refLabel(p.user, uid, 'User') : '',
    p.role ? humanize(p.role) : '',
    typeof p.reason === 'string' ? p.reason : '',
  ].filter(Boolean);
  return parts.join(' · ');
}

export default function PenaltiesScreen() {
  const { colors } = useTheme();
  const insets = useSafeAreaInsets();
  const { penalties, refreshAfter } = useEnforcement();
  const { items, loading, refreshing, error, refresh, searchItems, searching, setSearch } = penalties;
  const { show, toastProps } = useToast();
  const action = useEnforcementAction();

  const [filter, setFilter] = useState<Filter>('active');
  const [query, setQuery] = useState('');
  const [issueOpen, setIssueOpen] = useState(false);
  const [selectedId, setSelectedId] = useState<number | null>(null);
  const [confirming, setConfirming] = useState(false);

  // Push the box's text into the list; clear it when leaving so the shared
  // list isn't left filtered for the next screen.
  useEffect(() => { setSearch(query); }, [query, setSearch]);
  useEffect(() => () => setSearch(''), [setSearch]);

  // Server results replace the loaded rows while a (numeric) search is active.
  const sorted = useMemo(
    () => [...(searchItems ?? items)].sort((a, b) => Number(b.id) - Number(a.id)),
    [items, searchItems],
  );
  const activeCount = useMemo(() => sorted.filter(isPenaltyActive).length, [sorted]);
  const totalActive = useMemo(() => items.filter(isPenaltyActive).length, [items]);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    return sorted.filter((p) => {
      const active = isPenaltyActive(p);
      if (filter === 'active' && !active) return false;
      if (filter === 'voided' && active) return false;
      if (!q || searchItems !== null) return true; // the server already matched
      const hay = [p.id, userIdOf(p), businessIdOf(p), p.role, p.category, p.reason]
        .filter((v) => v !== null && v !== undefined)
        .join(' ')
        .toLowerCase();
      return hay.includes(q);
    });
  }, [sorted, filter, query, searchItems]);

  const selected = useMemo(
    () => items.find((p) => p.id === selectedId) ?? searchItems?.find((p) => p.id === selectedId) ?? null,
    [items, searchItems, selectedId],
  );

  const closeSheet = useCallback(() => {
    setSelectedId(null);
    setConfirming(false);
    action.clearError();
  }, [action]);

  const doVoid = async () => {
    if (!selected) return;
    const res = await action.run((t) => voidPenalty(selected.id, t), 'Could not void the penalty.');
    if (!res) return;
    closeSheet();
    show('Penalty voided');
    refreshAfter('penalty');
  };

  return (
    <ScreenWrapper>
      <ScreenHeader
        title="Penalties"
        subtitle={`${totalActive} active · ${items.length} total`}
        actionLabel="Issue"
        onAction={() => setIssueOpen(true)}
      />

      <View style={styles.controls}>
        <SearchBox value={query} onChangeText={setQuery} placeholder="Search by user ID, reason, role…" />
      </View>
      <FilterChips<Filter>
        options={[
          { key: 'active', label: 'Active', count: activeCount },
          { key: 'voided', label: 'Voided', count: sorted.length - activeCount },
          { key: 'all', label: 'All', count: sorted.length },
        ]}
        value={filter}
        onChange={setFilter}
      />

      <FlatList
        style={{ flex: 1 }}
        data={filtered}
        keyExtractor={(p) => String(p.id)}
        contentContainerStyle={[styles.listContent, { paddingBottom: insets.bottom + Spacing.xl }]}
        ItemSeparatorComponent={() => <View style={{ height: Spacing.sm }} />}
        keyboardShouldPersistTaps="handled"
        refreshControl={<RefreshControl refreshing={refreshing} onRefresh={refresh} />}
        ListHeaderComponent={
          <ListState
            loading={(loading && items.length === 0) || searching}
            error={error}
            empty={!loading && filtered.length === 0}
            emptyText={
              query.trim() || filter !== 'all' ? 'No penalties match this view.' : 'No penalties have been issued.'
            }
            onRetry={refresh}
          />
        }
        renderItem={({ item }) => {
          const active = isPenaltyActive(item);
          const expires = fmtDate(item.expires_at);
          return (
            <RecordRow
              edge={active ? colors.primaryContainer : colors.onSurfaceVariant}
              title={`${pointsLabel(item)} · ${humanize(item.category) || 'Penalty'}`}
              subtitle={subtitleOf(item)}
              pills={[
                { label: active ? 'Active' : 'Voided', color: active ? colors.primaryContainer : colors.onSurfaceVariant },
                ...(expires && active ? [{ label: `Expires ${expires}`, color: colors.onSurfaceVariant }] : []),
              ]}
              onPress={() => setSelectedId(item.id)}
            />
          );
        }}
      />

      <RecordSheet
        visible={selected !== null}
        title={selected ? `Penalty #${selected.id}` : ''}
        subtitle={selected ? subtitleOf(selected) : undefined}
        record={selected}
        onClose={closeSheet}
        actions={
          selected && isPenaltyActive(selected) ? (
            confirming ? (
              <ConfirmBar
                message="Void this penalty? Its points stop counting toward the user's suspension total."
                confirmLabel="Void penalty"
                danger
                busy={action.busy}
                error={action.error}
                onConfirm={doVoid}
                onCancel={() => { setConfirming(false); action.clearError(); }}
              />
            ) : (
              <SecondaryButton label="Void penalty" icon="remove-circle-outline" onPress={() => setConfirming(true)} flex />
            )
          ) : undefined
        }
      />

      <IssuePenaltyModal
        visible={issueOpen}
        onClose={() => setIssueOpen(false)}
        onIssued={() => {
          setIssueOpen(false);
          show('Penalty issued');
          refreshAfter('penalty');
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
