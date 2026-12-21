/**
 * app/users/enforcement/appeals.tsx
 *
 * Appeals — GET /api/admin/appeals/ and POST …/{id}/review/ (approve or
 * reject, with an optional "void the penalties" on approve).
 *
 * ⚠️ The appeals response body hasn't been seen yet. fetchAppeals() logs
 * every page IN FULL to the console ("📨 appeals — full body …"), and this
 * screen is deliberately generic until it's known:
 *   - a row shows its id, status, a best-effort one-line summary (the first
 *     of reason / message / explanation / … that's a string) and the date;
 *   - the row sheet lists EVERY field the backend sent;
 *   - "pending" is anything without another status.
 * Once the console shows the real fields, tighten types/enforcement.ts and
 * subtitleOf() below.
 *
 * Reviewing is two steps: pick Approve or Reject (with an optional note and
 * the void-penalties switch), then confirm.
 */

import React, { useCallback, useMemo, useState } from 'react';
import { FlatList, RefreshControl, StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import {
  ConfirmBar,
  FilterChips,
  ListState,
  PrimaryButton,
  RecordRow,
  RecordSheet,
  ScreenHeader,
  SearchBox,
  SecondaryButton,
  SwitchRow,
  TextField,
} from '@/components/enforcement/ui';
import ScreenWrapper from '@/components/ScreenWrapper';
import { Toast } from '@/components/support/Toast';
import { Spacing } from '@/constants/theme';
import { useEnforcement } from '@/context/EnforcementContext';
import { useTheme } from '@/context/ThemeContext';
import { useEnforcementAction } from '@/hooks/useEnforcementAction';
import { useToast } from '@/hooks/useToast';
import { reviewAppeal } from '@/services/actionsApi';
import { Appeal, AppealDecision } from '@/types/enforcement';
import { humanize } from '@/utils/drivers';
import { appealStatus, fmtDate, isAppealPending, refLabel, userIdOf } from '@/utils/enforcement';

type Filter = 'pending' | 'reviewed' | 'all';

const SUMMARY_KEYS = ['reason', 'message', 'explanation', 'statement', 'description', 'text', 'body'];

function subtitleOf(a: Appeal): string {
  const uid = userIdOf(a);
  const who = uid !== null || a.user ? refLabel(a.user, uid, 'User') : '';
  const key = SUMMARY_KEYS.find((k) => typeof a[k] === 'string' && (a[k] as string).trim());
  const text = key ? (a[key] as string).trim() : '';
  return [who, text].filter(Boolean).join(' · ');
}

export default function AppealsScreen() {
  const { colors } = useTheme();
  const insets = useSafeAreaInsets();
  const { appeals, refreshAfter } = useEnforcement();
  const { items, loading, refreshing, error, refresh } = appeals;
  const { show, toastProps } = useToast();
  const action = useEnforcementAction();

  const [filter, setFilter] = useState<Filter>('pending');
  const [query, setQuery] = useState('');
  const [selectedId, setSelectedId] = useState<number | null>(null);
  const [note, setNote] = useState('');
  const [voidPenalties, setVoidPenalties] = useState(false);
  const [decision, setDecision] = useState<AppealDecision | null>(null);

  const sorted = useMemo(() => [...items].sort((a, b) => Number(b.id) - Number(a.id)), [items]);
  const pendingCount = useMemo(() => sorted.filter(isAppealPending).length, [sorted]);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    return sorted.filter((a) => {
      const pending = isAppealPending(a);
      if (filter === 'pending' && !pending) return false;
      if (filter === 'reviewed' && pending) return false;
      if (!q) return true;
      return [a.id, userIdOf(a), appealStatus(a), subtitleOf(a)]
        .filter((v) => v !== null && v !== undefined)
        .join(' ')
        .toLowerCase()
        .includes(q);
    });
  }, [sorted, filter, query]);

  const selected = useMemo(() => items.find((a) => a.id === selectedId) ?? null, [items, selectedId]);

  const openAppeal = (id: number) => {
    setSelectedId(id);
    setNote('');
    setVoidPenalties(false);
    setDecision(null);
    action.clearError();
  };

  const closeSheet = useCallback(() => {
    setSelectedId(null);
    setDecision(null);
    action.clearError();
  }, [action]);

  const submit = async () => {
    if (!selected || !decision) return;
    const res = await action.run(
      (t) =>
        reviewAppeal(
          selected.id,
          { decision, note, void_penalties: decision === 'approve' && voidPenalties },
          t,
        ),
      'Could not review the appeal.',
    );
    if (!res) return;
    closeSheet();
    show(decision === 'approve' ? 'Appeal approved' : 'Appeal rejected');
    refreshAfter('appeal');
  };

  const reviewActions =
    selected && isAppealPending(selected) ? (
      decision ? (
        <ConfirmBar
          message={
            decision === 'approve'
              ? `Approve this appeal${voidPenalties ? ' and void its penalties' : ''}?`
              : 'Reject this appeal? The penalty or suspension stays in place.'
          }
          confirmLabel={decision === 'approve' ? 'Approve' : 'Reject'}
          danger={decision === 'reject'}
          busy={action.busy}
          error={action.error}
          onConfirm={submit}
          onCancel={() => { setDecision(null); action.clearError(); }}
        />
      ) : (
        <View style={{ flex: 1, gap: Spacing.xs }}>
          <TextField
            label="Note (optional)"
            value={note}
            onChangeText={setNote}
            placeholder="Shown with the decision"
            multiline
            autoCapitalize="sentences"
          />
          <SwitchRow
            label="Also void the related penalties"
            hint="Only applies when approving."
            value={voidPenalties}
            onChange={setVoidPenalties}
          />
          <View style={styles.decisionRow}>
            <SecondaryButton label="Reject" icon="close-outline" onPress={() => setDecision('reject')} flex />
            <PrimaryButton label="Approve" onPress={() => setDecision('approve')} flex />
          </View>
        </View>
      )
    ) : undefined;

  return (
    <ScreenWrapper>
      <ScreenHeader title="Appeals" subtitle={`${pendingCount} pending · ${sorted.length} total`} />

      <View style={styles.controls}>
        <SearchBox value={query} onChangeText={setQuery} placeholder="Search by appeal or user ID…" />
      </View>
      <FilterChips<Filter>
        options={[
          { key: 'pending', label: 'Pending', count: pendingCount },
          { key: 'reviewed', label: 'Reviewed', count: sorted.length - pendingCount },
          { key: 'all', label: 'All', count: sorted.length },
        ]}
        value={filter}
        onChange={setFilter}
      />

      <FlatList
        style={{ flex: 1 }}
        data={filtered}
        keyExtractor={(a) => String(a.id)}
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
              query.trim() || filter !== 'all' ? 'No appeals match this view.' : 'No appeals have been submitted.'
            }
            onRetry={refresh}
          />
        }
        renderItem={({ item }) => {
          const pending = isAppealPending(item);
          const status = appealStatus(item);
          const date = fmtDate(item.created_at ?? item.submitted_at);
          return (
            <RecordRow
              edge={pending ? colors.primaryContainer : colors.onSurfaceVariant}
              title={`Appeal #${item.id}`}
              subtitle={subtitleOf(item)}
              pills={[
                {
                  label: pending ? 'Pending' : humanize(status) || 'Reviewed',
                  color: pending ? colors.primaryContainer : colors.onSurfaceVariant,
                },
                ...(date ? [{ label: date, color: colors.onSurfaceVariant }] : []),
              ]}
              onPress={() => openAppeal(item.id)}
            />
          );
        }}
      />

      <RecordSheet
        visible={selected !== null}
        title={selected ? `Appeal #${selected.id}` : ''}
        subtitle={selected ? subtitleOf(selected) : undefined}
        record={selected}
        onClose={closeSheet}
        actions={reviewActions}
      />

      <Toast {...toastProps} />
    </ScreenWrapper>
  );
}

const styles = StyleSheet.create({
  controls: { paddingHorizontal: Spacing.gutter, paddingTop: Spacing.sm, paddingBottom: Spacing.xs },
  listContent: { paddingHorizontal: Spacing.gutter, paddingTop: Spacing.sm, flexGrow: 1 },
  decisionRow: { flexDirection: 'row', gap: Spacing.sm },
});
