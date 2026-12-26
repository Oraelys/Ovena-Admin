/**
 * app/users/enforcement/suspensions.tsx
 *
 * Suspensions — GET /api/admin/suspensions/, POST to issue, POST …/{id}/lift/.
 *
 * Same shape as the penalties screen: shared list from EnforcementContext,
 * status chips + scope chips over the loaded rows. Search: a NUMBER goes to the
 * server as a user ID and as a business ID (…/suspensions/?user_id= and
 * ?business_id=, merged); other text matches over the loaded rows. a row sheet with
 * every field and a Lift action (active suspensions only, confirm first).
 * "Issue" opens the suspension form (profile / account / business scope).
 */

import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { FlatList, RefreshControl, StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { IssueSuspensionModal } from '@/components/enforcement/IssueModals';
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
import { liftSuspension } from '@/services/actionsApi';
import { Suspension } from '@/types/enforcement';
import { humanize } from '@/utils/drivers';
import {
  businessIdOf,
  fmtDate,
  isSuspensionActive,
  refLabel,
  userIdOf,
} from '@/utils/enforcement';

type Status = 'active' | 'lifted' | 'all';
type ScopeFilter = 'all' | 'profile' | 'account' | 'business';

function targetOf(s: Suspension): string {
  const uid = userIdOf(s);
  const bid = businessIdOf(s);
  return [
    uid !== null || s.user ? refLabel(s.user, uid, 'User') : '',
    s.role ? humanize(s.role) : '',
    bid !== null || s.business ? refLabel(s.business, bid, 'Business') : '',
  ]
    .filter(Boolean)
    .join(' · ');
}

function subtitleOf(s: Suspension): string {
  return [targetOf(s), typeof s.reason === 'string' ? s.reason : ''].filter(Boolean).join(' · ');
}

export default function SuspensionsScreen() {
  const { colors } = useTheme();
  const insets = useSafeAreaInsets();
  const { suspensions, refreshAfter } = useEnforcement();
  const { items, loading, refreshing, error, refresh, searchItems, searching, setSearch } = suspensions;
  const { show, toastProps } = useToast();
  const action = useEnforcementAction();

  const [status, setStatus] = useState<Status>('active');
  const [scope, setScope] = useState<ScopeFilter>('all');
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
  const activeCount = useMemo(() => sorted.filter(isSuspensionActive).length, [sorted]);
  const totalActive = useMemo(() => items.filter(isSuspensionActive).length, [items]);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    return sorted.filter((s) => {
      const active = isSuspensionActive(s);
      if (status === 'active' && !active) return false;
      if (status === 'lifted' && active) return false;
      if (scope !== 'all' && String(s.scope ?? '').toLowerCase() !== scope) return false;
      if (!q || searchItems !== null) return true; // the server already matched
      const hay = [s.id, userIdOf(s), businessIdOf(s), s.role, s.scope, s.level, s.reason]
        .filter((v) => v !== null && v !== undefined)
        .join(' ')
        .toLowerCase();
      return hay.includes(q);
    });
  }, [sorted, status, scope, query, searchItems]);

  const selected = useMemo(
    () => items.find((s) => s.id === selectedId) ?? searchItems?.find((s) => s.id === selectedId) ?? null,
    [items, searchItems, selectedId],
  );

  const closeSheet = useCallback(() => {
    setSelectedId(null);
    setConfirming(false);
    action.clearError();
  }, [action]);

  const doLift = async () => {
    if (!selected) return;
    const res = await action.run((t) => liftSuspension(selected.id, t), 'Could not lift the suspension.');
    if (!res) return;
    closeSheet();
    show('Suspension lifted');
    refreshAfter('suspension');
  };

  return (
    <ScreenWrapper>
      <ScreenHeader
        title="Suspensions"
        subtitle={`${totalActive} active · ${items.length} total`}
        actionLabel="Issue"
        onAction={() => setIssueOpen(true)}
      />

      <View style={styles.controls}>
        <SearchBox value={query} onChangeText={setQuery} placeholder="Search by user or business ID, reason…" />
      </View>
      <FilterChips<Status>
        options={[
          { key: 'active', label: 'Active', count: activeCount },
          { key: 'lifted', label: 'Lifted / expired', count: sorted.length - activeCount },
          { key: 'all', label: 'All', count: sorted.length },
        ]}
        value={status}
        onChange={setStatus}
      />
      <View style={{ height: Spacing.xs }} />
      <FilterChips<ScopeFilter>
        options={[
          { key: 'all', label: 'Any scope' },
          { key: 'profile', label: 'Profile' },
          { key: 'account', label: 'Account' },
          { key: 'business', label: 'Business' },
        ]}
        value={scope}
        onChange={setScope}
      />

      <FlatList
        style={{ flex: 1 }}
        data={filtered}
        keyExtractor={(s) => String(s.id)}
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
              query.trim() || status !== 'all' || scope !== 'all'
                ? 'No suspensions match this view.'
                : 'No suspensions have been issued.'
            }
            onRetry={refresh}
          />
        }
        renderItem={({ item }) => {
          const active = isSuspensionActive(item);
          const until = fmtDate(item.expires_at);
          return (
            <RecordRow
              edge={active ? colors.error : colors.onSurfaceVariant}
              title={`${humanize(String(item.scope ?? '')) || 'Suspension'} suspension`}
              subtitle={subtitleOf(item)}
              pills={[
                { label: active ? 'Active' : 'Lifted', color: active ? colors.error : colors.onSurfaceVariant },
                ...(item.level ? [{ label: humanize(String(item.level)), color: colors.primaryContainer }] : []),
                ...(until && active ? [{ label: `Until ${until}`, color: colors.onSurfaceVariant }] : []),
              ]}
              onPress={() => setSelectedId(item.id)}
            />
          );
        }}
      />

      <RecordSheet
        visible={selected !== null}
        title={selected ? `Suspension #${selected.id}` : ''}
        subtitle={selected ? subtitleOf(selected) : undefined}
        record={selected}
        onClose={closeSheet}
        actions={
          selected && isSuspensionActive(selected) ? (
            confirming ? (
              <ConfirmBar
                message="Lift this suspension? The restrictions are removed straight away."
                confirmLabel="Lift suspension"
                busy={action.busy}
                error={action.error}
                onConfirm={doLift}
                onCancel={() => { setConfirming(false); action.clearError(); }}
              />
            ) : (
              <SecondaryButton label="Lift suspension" icon="lock-open-outline" onPress={() => setConfirming(true)} flex />
            )
          ) : undefined
        }
      />

      <IssueSuspensionModal
        visible={issueOpen}
        onClose={() => setIssueOpen(false)}
        onIssued={() => {
          setIssueOpen(false);
          show('Suspension issued');
          refreshAfter('suspension');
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
