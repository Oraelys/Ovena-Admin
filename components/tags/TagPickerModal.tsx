/**
 * components/tags/TagPickerModal.tsx
 *
 * Multi-select list of GlobalTags, used wherever a tag set is being built:
 * a tag group's members and extra tags on a business category.
 *
 *   <TagPickerModal selectedIds={ids} onToggle={(tag) => …} onClose={…} />
 *
 * Search is SERVER-SIDE (usePagedTagList): the typed text goes to the
 * global-tags endpoint after a short pause and the list reloads from page 1,
 * so any tag can be found, not just those on pages already loaded. Scrolling
 * to the end loads more. Skeleton rows show while loading.
 *
 * It's a full-screen page sheet; on Android that window is drawn edge-to-edge
 * under the status bar, so the header gets the top inset itself.
 */

import { Ionicons } from '@expo/vector-icons';
import React, { useState } from 'react';
import {
  FlatList,
  Modal,
  Platform,
  Pressable,
  StatusBar,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { PickerRowSkeletons } from '@/components/tags/Skeletons';
import { FontFamily, Radius, Spacing } from '@/constants/theme';
import { useTheme } from '@/context/ThemeContext';
import { usePagedTagList } from '@/hooks/usePagedTagList';
import { fetchGlobalTags } from '@/services/tagsApi';
import { GlobalTag } from '@/types/tags';

export function TagPickerModal({
  title = 'Choose tags', selectedIds, onToggle, onClose,
}: {
  title?: string;
  selectedIds: number[];
  onToggle: (tag: GlobalTag) => void;
  onClose: () => void;
}) {
  const { colors } = useTheme();
  const insets = useSafeAreaInsets();
  const [query, setQuery] = useState('');
  const { items, count, loading, loadingMore, error, hasMore, loadMore, searchPending } =
    usePagedTagList<GlobalTag>(fetchGlobalTags, 'global tags', query);

  const topPad = Platform.OS === 'android' ? Math.max(insets.top, StatusBar.currentHeight ?? 0) : 0;
  const selected = new Set(selectedIds);

  return (
    <Modal visible animationType="slide" presentationStyle="pageSheet" statusBarTranslucent onRequestClose={onClose}>
      <View style={[styles.sheet, { backgroundColor: colors.background, paddingTop: topPad }]}>
        <View style={[styles.header, { borderBottomColor: colors.borderSubtle }]}>
          <View>
            <Text style={[styles.title, { color: colors.onSurface }]}>{title}</Text>
            <Text style={[styles.sub, { color: colors.onSurfaceVariant }]}>{selectedIds.length} selected</Text>
          </View>
          <Pressable onPress={onClose} style={[styles.doneBtn, { backgroundColor: colors.primaryContainer }]}>
            <Text style={[styles.doneText, { color: colors.onPrimaryContainer }]}>Done</Text>
          </Pressable>
        </View>

        <View style={[styles.searchWrap, { backgroundColor: colors.surfaceContainer, borderColor: colors.borderSubtle }]}>
          <Ionicons name="search-outline" size={18} color={colors.onSurfaceVariant} />
          <TextInput
            style={[styles.searchInput, { color: colors.onSurface }]}
            placeholder="Search tags by name…"
            placeholderTextColor={colors.onSurfaceVariant + '80'}
            value={query}
            onChangeText={setQuery}
            autoCapitalize="none"
            autoCorrect={false}
          />
          {query.length > 0 && (
            <Pressable onPress={() => setQuery('')} hitSlop={8}>
              <Ionicons name="close-circle" size={18} color={colors.onSurfaceVariant} />
            </Pressable>
          )}
        </View>

        {!!error && <Text style={[styles.error, { color: colors.error }]}>{error}</Text>}

        {(loading || searchPending) && items.length === 0 ? (
          <PickerRowSkeletons count={8} />
        ) : (
          <FlatList
            data={items}
            keyExtractor={(t) => String(t.id)}
            keyboardShouldPersistTaps="handled"
            contentContainerStyle={{ paddingHorizontal: Spacing.gutter, paddingBottom: insets.bottom + Spacing.xl }}
            ItemSeparatorComponent={() => <View style={{ height: Spacing.xs }} />}
            onEndReachedThreshold={0.4}
            onEndReached={loadMore}
            ListEmptyComponent={
              <Text style={[styles.empty, { color: colors.onSurfaceVariant }]}>
                {query.trim() ? 'No tags match your search.' : 'No tags yet.'}
              </Text>
            }
            ListFooterComponent={
              loadingMore ? (
                <View style={{ marginHorizontal: -Spacing.gutter, marginTop: Spacing.xs }}>
                  <PickerRowSkeletons count={2} />
                </View>
              ) : items.length > 0 ? (
                <Text style={[styles.footer, { color: colors.onSurfaceVariant }]}>
                  {items.length} of {count}{hasMore ? ' — scroll for more' : ''}
                </Text>
              ) : null
            }
            renderItem={({ item }) => {
              const on = selected.has(item.id);
              return (
                <Pressable
                  onPress={() => onToggle(item)}
                  style={({ pressed }) => [
                    styles.row,
                    {
                      backgroundColor: on ? colors.primaryContainer + '1A' : colors.surfaceContainer,
                      borderColor: on ? colors.primaryContainer : colors.borderSubtle,
                      opacity: pressed ? 0.85 : 1,
                    },
                  ]}
                >
                  <Ionicons
                    name={on ? 'checkbox' : 'square-outline'}
                    size={22}
                    color={on ? colors.primaryContainer : colors.onSurfaceVariant}
                  />
                  <View style={{ flex: 1, gap: 2 }}>
                    <Text style={[styles.name, { color: colors.onSurface }]} numberOfLines={1}>{item.name}</Text>
                    <Text style={[styles.meta, { color: colors.onSurfaceVariant }]} numberOfLines={1}>
                      #{item.id}{item.group_name ? ` · ${item.group_name}` : ' · no group'}
                    </Text>
                  </View>
                </Pressable>
              );
            }}
          />
        )}
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  sheet: { flex: 1 },
  header: {
    flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between',
    paddingHorizontal: Spacing.gutter, paddingVertical: Spacing.md, borderBottomWidth: StyleSheet.hairlineWidth,
  },
  title: { fontFamily: FontFamily.heading, fontSize: 18, fontWeight: '700' },
  sub: { fontFamily: FontFamily.body, fontSize: 12, marginTop: 2 },
  doneBtn: { borderRadius: Radius.full, paddingHorizontal: Spacing.md, paddingVertical: 8 },
  doneText: { fontFamily: FontFamily.body, fontSize: 13, fontWeight: '700' },
  searchWrap: {
    flexDirection: 'row', alignItems: 'center', gap: Spacing.xs, borderWidth: 1, borderRadius: Radius.full,
    paddingHorizontal: Spacing.md, height: 44, margin: Spacing.gutter,
  },
  searchInput: { flex: 1, fontFamily: FontFamily.body, fontSize: 13, height: '100%' },
  error: { fontFamily: FontFamily.body, fontSize: 12, paddingHorizontal: Spacing.gutter, marginBottom: Spacing.xs },
  empty: { fontFamily: FontFamily.body, fontSize: 13, textAlign: 'center', marginTop: Spacing.lg },
  footer: { fontFamily: FontFamily.body, fontSize: 11, textAlign: 'center', marginTop: Spacing.md },
  row: {
    flexDirection: 'row', alignItems: 'center', gap: Spacing.sm, borderWidth: 1,
    borderRadius: Radius.lg, padding: Spacing.sm,
  },
  name: { fontFamily: FontFamily.heading, fontSize: 14, fontWeight: '700' },
  meta: { fontFamily: FontFamily.body, fontSize: 12 },
});
