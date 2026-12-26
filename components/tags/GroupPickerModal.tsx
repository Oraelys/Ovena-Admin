/**
 * components/tags/GroupPickerModal.tsx
 *
 * Single-select list of tag groups with a "No group" choice on top — used to
 * give a tag a group (or take it out of one). Search is SERVER-SIDE, with
 * skeleton rows while loading; see TagPickerModal for the shared behaviour
 * (page sheet, Android status-bar padding, paging).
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
import { fetchTagGroups } from '@/services/tagsApi';
import { TagGroup } from '@/types/tags';

export function GroupPickerModal({
  selectedId, onSelect, onClose,
}: {
  selectedId: number | null;
  /** `null` = "No group". */
  onSelect: (group: TagGroup | null) => void;
  onClose: () => void;
}) {
  const { colors } = useTheme();
  const insets = useSafeAreaInsets();
  const [query, setQuery] = useState('');
  const { items, count, loading, loadingMore, error, loadMore, searchPending } =
    usePagedTagList<TagGroup>(fetchTagGroups, 'tag groups', query);

  const topPad = Platform.OS === 'android' ? Math.max(insets.top, StatusBar.currentHeight ?? 0) : 0;

  return (
    <Modal visible animationType="slide" presentationStyle="pageSheet" statusBarTranslucent onRequestClose={onClose}>
      <View style={[styles.sheet, { backgroundColor: colors.background, paddingTop: topPad }]}>
        <View style={[styles.header, { borderBottomColor: colors.borderSubtle }]}>
          <Text style={[styles.title, { color: colors.onSurface }]}>Choose a group</Text>
          <Pressable onPress={onClose} style={[styles.closeBtn, { backgroundColor: colors.primaryContainer }]}>
            <Text style={[styles.closeText, { color: colors.onPrimaryContainer }]}>Close</Text>
          </Pressable>
        </View>

        <View style={[styles.searchWrap, { backgroundColor: colors.surfaceContainer, borderColor: colors.borderSubtle }]}>
          <Ionicons name="search-outline" size={18} color={colors.onSurfaceVariant} />
          <TextInput
            style={[styles.searchInput, { color: colors.onSurface }]}
            placeholder="Search groups by name…"
            placeholderTextColor={colors.onSurfaceVariant + '80'}
            value={query}
            onChangeText={setQuery}
            autoCapitalize="none"
            autoCorrect={false}
          />
        </View>

        {!!error && <Text style={[styles.error, { color: colors.error }]}>{error}</Text>}

        {(loading || searchPending) && items.length === 0 ? (
          <PickerRowSkeletons count={6} />
        ) : (
          <FlatList
            data={items}
            keyExtractor={(g) => String(g.id)}
            keyboardShouldPersistTaps="handled"
            contentContainerStyle={{ paddingHorizontal: Spacing.gutter, paddingBottom: insets.bottom + Spacing.xl }}
            ItemSeparatorComponent={() => <View style={{ height: Spacing.xs }} />}
            onEndReachedThreshold={0.4}
            onEndReached={loadMore}
            ListHeaderComponent={
              <Pressable
                onPress={() => onSelect(null)}
                style={[
                  styles.row,
                  {
                    backgroundColor: selectedId === null ? colors.primaryContainer + '1A' : colors.surfaceContainer,
                    borderColor: selectedId === null ? colors.primaryContainer : colors.borderSubtle,
                    marginBottom: Spacing.xs,
                  },
                ]}
              >
                <Ionicons name="remove-circle-outline" size={20} color={colors.onSurfaceVariant} />
                <Text style={[styles.name, { color: colors.onSurface, flex: 1 }]}>No group</Text>
                {selectedId === null && <Ionicons name="checkmark-circle" size={20} color={colors.primaryContainer} />}
              </Pressable>
            }
            ListEmptyComponent={
              <Text style={[styles.empty, { color: colors.onSurfaceVariant }]}>
                {query.trim() ? 'No groups match your search.' : 'No tag groups yet.'}
              </Text>
            }
            ListFooterComponent={
              loadingMore ? (
                <View style={{ marginHorizontal: -Spacing.gutter, marginTop: Spacing.xs }}>
                  <PickerRowSkeletons count={2} />
                </View>
              ) : items.length > 0 ? (
                <Text style={[styles.footer, { color: colors.onSurfaceVariant }]}>{items.length} of {count}</Text>
              ) : null
            }
            renderItem={({ item }) => {
              const on = item.id === selectedId;
              return (
                <Pressable
                  onPress={() => onSelect(item)}
                  style={({ pressed }) => [
                    styles.row,
                    {
                      backgroundColor: on ? colors.primaryContainer + '1A' : colors.surfaceContainer,
                      borderColor: on ? colors.primaryContainer : colors.borderSubtle,
                      opacity: pressed ? 0.85 : 1,
                    },
                  ]}
                >
                  <View style={{ flex: 1, gap: 2 }}>
                    <Text style={[styles.name, { color: colors.onSurface }]} numberOfLines={1}>{item.name}</Text>
                    <Text style={[styles.meta, { color: colors.onSurfaceVariant }]}>
                      #{item.id} · {item.tags_count} tag{item.tags_count === 1 ? '' : 's'}
                    </Text>
                  </View>
                  {on && <Ionicons name="checkmark-circle" size={20} color={colors.primaryContainer} />}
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
  closeBtn: { borderRadius: Radius.full, paddingHorizontal: Spacing.md, paddingVertical: 8 },
  closeText: { fontFamily: FontFamily.body, fontSize: 13, fontWeight: '700' },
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
