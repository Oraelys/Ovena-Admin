/**
 * app/ops/tags/global-tags.tsx
 *
 * Global tags — the tag library.
 *   GET    …/global-tags/list/?limit&offset   paginated, search is SERVER-SIDE
 *   POST   …/global-tags/                     "New"   (idempotent by name)
 *   PATCH  …/global-tags/{id}/                "Edit"  (name / group)
 *   DELETE …/global-tags/{id}/                "Delete" (confirm first)
 *
 * Search sends the typed text to the server (debounced) and reloads from the
 * first page, so any tag can be found, not just the pages already loaded.
 * Tap a row for every field and the Edit / Delete actions.
 */

import React, { useCallback, useMemo, useState } from 'react';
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
import { TagFormModal } from '@/components/tags/TagFormModals';
import { FontFamily, Spacing } from '@/constants/theme';
import { useTheme } from '@/context/ThemeContext';
import { useEnforcementAction } from '@/hooks/useEnforcementAction';
import { usePagedTagList } from '@/hooks/usePagedTagList';
import { useToast } from '@/hooks/useToast';
import { deleteGlobalTag, fetchGlobalTags } from '@/services/tagsApi';
import { GlobalTag } from '@/types/tags';

export default function GlobalTagsScreen() {
  const { colors } = useTheme();
  const insets = useSafeAreaInsets();
  const { show, toastProps } = useToast();
  const action = useEnforcementAction();

  const [query, setQuery] = useState('');
  const list = usePagedTagList<GlobalTag>(fetchGlobalTags, 'global tags', query);

  const [formOpen, setFormOpen] = useState(false);
  const [editing, setEditing] = useState<GlobalTag | null>(null);
  const [selectedId, setSelectedId] = useState<number | null>(null);
  const [confirming, setConfirming] = useState(false);

  const selected = useMemo(() => list.items.find((t) => t.id === selectedId) ?? null, [list.items, selectedId]);

  const closeSheet = useCallback(() => {
    setSelectedId(null);
    setConfirming(false);
    action.clearError();
  }, [action]);

  const openNew = () => {
    setEditing(null);
    setFormOpen(true);
  };

  const openEdit = () => {
    const tag = selected;
    closeSheet();
    // Let the sheet finish dismissing — iOS can't present a second modal mid-dismiss.
    setTimeout(() => {
      setEditing(tag);
      setFormOpen(true);
    }, 350);
  };

  const doDelete = async () => {
    if (!selected) return;
    const res = await action.run((t) => deleteGlobalTag(selected.id, t).then(() => true), 'Could not delete the tag.');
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
        title="Global tags"
        subtitle={list.loading && list.items.length === 0 ? 'Loading…' : `${list.count} ${query.trim() ? 'matching' : 'total'}`}
        actionLabel="New"
        onAction={openNew}
      />

      <View style={styles.controls}>
        <SearchBox value={query} onChangeText={setQuery} placeholder="Search tags by name…" />
      </View>

      <FlatList
        style={{ flex: 1 }}
        data={showSkeleton ? [] : list.items}
        keyExtractor={(t) => String(t.id)}
        contentContainerStyle={[styles.listContent, { paddingBottom: insets.bottom + Spacing.xl }]}
        ItemSeparatorComponent={() => <View style={{ height: Spacing.sm }} />}
        keyboardShouldPersistTaps="handled"
        refreshControl={<RefreshControl refreshing={false} onRefresh={list.refresh} />}
        onEndReachedThreshold={0.4}
        onEndReached={list.loadMore}
        ListHeaderComponent={
          showSkeleton ? (
            <RowSkeletons count={7} />
          ) : (
            <ListState
              loading={false}
              error={list.error}
              empty={!list.loading && !list.searchPending && list.items.length === 0}
              emptyText={query.trim() ? 'No tags match your search.' : 'No tags yet — tap New to create one.'}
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
            edge={item.group ? colors.primaryContainer : colors.onSurfaceVariant}
            title={item.name}
            subtitle={`#${item.id}`}
            pills={[
              item.group_name
                ? { label: item.group_name, color: colors.primaryContainer }
                : { label: 'No group', color: colors.onSurfaceVariant },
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
        subtitle={selected ? `Tag #${selected.id}` : undefined}
        record={selected ? { ...selected } : null}
        onClose={closeSheet}
        actions={
          selected ? (
            confirming ? (
              <ConfirmBar
                message={`Delete "${selected.name}"? This can't be undone. If the tag is still in use the server may refuse.`}
                confirmLabel="Delete tag"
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

      <TagFormModal
        visible={formOpen}
        tag={editing}
        onClose={() => setFormOpen(false)}
        onSaved={(tag, created) => {
          setFormOpen(false);
          show(created ? `Tag "${tag.name}" ready` : 'Tag updated');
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
