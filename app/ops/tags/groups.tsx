/**
 * app/ops/tags/groups.tsx
 *
 * Tag groups.
 *   GET    …/tag-groups/?limit&offset   paginated, search is SERVER-SIDE
 *   POST   …/tag-groups/                "New"
 *   PUT    …/tag-groups/{id}/           "Edit" (name, image, member tags)
 *   DELETE …/tag-groups/{id}/           "Delete" (confirm first)
 *
 * A group only carries tag IDS, so the detail sheet shows names from the
 * shared tag-name cache, which is filled once when the screen opens.
 */

import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { FlatList, RefreshControl, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import {
  ConfirmBar,
  ListState,
  RecordRow,
  RecordSheet,
  ScreenHeader,
  SearchBox,
  SecondaryButton,
} from '@/components/enforcement/ui';
import ScreenWrapper from '@/components/ScreenWrapper';
import { Toast } from '@/components/support/Toast';
import { RowSkeletons } from '@/components/tags/Skeletons';
import { GroupFormModal } from '@/components/tags/TagFormModals';
import { FontFamily, Spacing } from '@/constants/theme';
import { useAuth } from '@/context/AuthContext';
import { useTheme } from '@/context/ThemeContext';
import { useEnforcementAction } from '@/hooks/useEnforcementAction';
import { usePagedTagList } from '@/hooks/usePagedTagList';
import { useToast } from '@/hooks/useToast';
import { deleteTagGroup, fetchTagGroups, primeTagNames } from '@/services/tagsApi';
import { TagGroup } from '@/types/tags';
import { tagNameFor } from '@/utils/tags';

export default function TagGroupsScreen() {
  const { colors } = useTheme();
  const insets = useSafeAreaInsets();
  const { tokens } = useAuth();
  const { show, toastProps } = useToast();
  const action = useEnforcementAction();

  const [query, setQuery] = useState('');
  const list = usePagedTagList<TagGroup>(fetchTagGroups, 'tag groups', query);

  const [formOpen, setFormOpen] = useState(false);
  const [editing, setEditing] = useState<TagGroup | null>(null);
  const [selectedId, setSelectedId] = useState<number | null>(null);
  const [confirming, setConfirming] = useState(false);
  const [, setNamesLoaded] = useState(0);

  // Member tags are ids — load the names once so the sheet can show them.
  const token = tokens?.accessToken;
  useEffect(() => {
    if (token) primeTagNames(token).then(() => setNamesLoaded((n) => n + 1));
  }, [token]);

  const selected = useMemo(() => list.items.find((g) => g.id === selectedId) ?? null, [list.items, selectedId]);

  /** The group as shown in the sheet: tag ids swapped for names. */
  const sheetRecord = useMemo(
    () => (selected ? { ...selected, tags: selected.tags.map(tagNameFor).join(', ') || '—' } : null),
    [selected],
  );

  const closeSheet = useCallback(() => {
    setSelectedId(null);
    setConfirming(false);
    action.clearError();
  }, [action]);

  const openEdit = () => {
    const group = selected;
    closeSheet();
    // Let the sheet finish dismissing — iOS can't present a second modal mid-dismiss.
    setTimeout(() => {
      setEditing(group);
      setFormOpen(true);
    }, 350);
  };

  const doDelete = async () => {
    if (!selected) return;
    const res = await action.run((t) => deleteTagGroup(selected.id, t).then(() => true), 'Could not delete the group.');
    if (!res) return;
    const name = selected.name;
    closeSheet();
    show(`Deleted "${name}"`);
    list.refresh();
  };

  const showSkeleton = (list.loading || list.searchPending) && list.items.length === 0;

  return (
    <ScreenWrapper>
      <ScreenHeader
        title="Tag groups"
        subtitle={list.loading && list.items.length === 0 ? 'Loading…' : `${list.count} ${query.trim() ? 'matching' : 'total'}`}
        actionLabel="New"
        onAction={() => {
          setEditing(null);
          setFormOpen(true);
        }}
      />

      <View style={styles.controls}>
        <SearchBox value={query} onChangeText={setQuery} placeholder="Search groups by name…" />
      </View>

      <FlatList
        style={{ flex: 1 }}
        data={showSkeleton ? [] : list.items}
        keyExtractor={(g) => String(g.id)}
        contentContainerStyle={[styles.listContent, { paddingBottom: insets.bottom + Spacing.xl }]}
        ItemSeparatorComponent={() => <View style={{ height: Spacing.sm }} />}
        keyboardShouldPersistTaps="handled"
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
              empty={!list.loading && !list.searchPending && list.items.length === 0}
              emptyText={query.trim() ? 'No groups match your search.' : 'No tag groups yet — tap New to create one.'}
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
        renderItem={({ item }) => (
          <RecordRow
            edge={item.tags_count > 0 ? colors.primaryContainer : colors.onSurfaceVariant}
            title={item.name}
            subtitle={`#${item.id}`}
            pills={[
              {
                label: `${item.tags_count} tag${item.tags_count === 1 ? '' : 's'}`,
                color: item.tags_count > 0 ? colors.primaryContainer : colors.onSurfaceVariant,
              },
            ]}
            onPress={() => {
              setConfirming(false);
              setSelectedId(item.id);
            }}
          />
        )}
      />

      <RecordSheet
        visible={selected !== null}
        title={selected?.name ?? ''}
        subtitle={selected ? `Group #${selected.id}` : undefined}
        record={sheetRecord}
        onClose={closeSheet}
        actions={
          selected ? (
            confirming ? (
              <ConfirmBar
                message={`Delete the group "${selected.name}"? Its ${selected.tags_count} tag${selected.tags_count === 1 ? '' : 's'} are not deleted. If the group is still in use the server may refuse.`}
                confirmLabel="Delete group"
                danger
                busy={action.busy}
                error={action.error}
                onConfirm={doDelete}
                onCancel={() => { setConfirming(false); action.clearError(); }}
              />
            ) : (
              <>
                <SecondaryButton label="Edit" icon="create-outline" onPress={openEdit} flex />
                <SecondaryButton label="Delete" icon="trash-outline" onPress={() => setConfirming(true)} flex />
              </>
            )
          ) : undefined
        }
      />

      <GroupFormModal
        visible={formOpen}
        group={editing}
        onClose={() => setFormOpen(false)}
        onSaved={(group, created) => {
          setFormOpen(false);
          show(created ? `Group "${group.name}" created` : 'Group updated');
          list.refresh();
        }}
      />

      <Toast {...toastProps} />
    </ScreenWrapper>
  );
}

const styles = StyleSheet.create({
  controls: { paddingHorizontal: Spacing.gutter, paddingTop: Spacing.sm, paddingBottom: Spacing.xs },
  listContent: { paddingHorizontal: Spacing.gutter, paddingTop: Spacing.sm, flexGrow: 1 },
  footer: { fontFamily: FontFamily.body, fontSize: 11, textAlign: 'center', marginTop: Spacing.md },
});
