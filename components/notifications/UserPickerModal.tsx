/**
 * components/notifications/UserPickerModal.tsx
 *
 * Full-height multi-select picker for choosing individual notification
 * recipients. Selection lives in the PARENT (selectedIds / onToggle), so the
 * picker can be closed and reopened without losing anything.
 *
 * Data comes from useAdminUsers (GET /api/admin/users/, 20 per page). Search
 * is SERVER-SIDE: the typed text is sent to the users endpoint (debounced)
 * and the list reloads from the first page, so users beyond the pages loaded
 * so far can be found. Scrolling to the end loads more results.
 *
 * Render this ONLY while it's open — `{open && <UserPickerModal … />}` —
 * so merely opening the send screen doesn't fetch the users list.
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

import { Skeleton } from '@/components/Skeleton';
import { FontFamily, Radius, Spacing } from '@/constants/theme';
import { useTheme } from '@/context/ThemeContext';
import { useAdminUsers } from '@/hooks/useAdminUsers';

export function UserPickerModal({
  selectedIds,
  onToggle,
  onClose,
}: {
  selectedIds: number[];
  onToggle: (id: number) => void;
  onClose: () => void;
}) {
  const { colors } = useTheme();
  const insets = useSafeAreaInsets();
  const [query, setQuery] = useState('');
  const { allUsers, totalCount, loading, loadingMore, error, hasMore, loadMore, searchPending } =
    useAdminUsers(query);

  // On Android the modal is its own window drawn edge-to-edge, so without
  // this the header sits UNDER the status bar. (iOS's pageSheet already
  // starts below it.)
  const topPad = Platform.OS === 'android' ? Math.max(insets.top, StatusBar.currentHeight ?? 0) : 0;

  return (
    <Modal
      visible
      animationType="slide"
      presentationStyle="pageSheet"
      statusBarTranslucent
      onRequestClose={onClose}
    >
      <View style={[styles.sheet, { backgroundColor: colors.background, paddingTop: topPad }]}>
        <View style={[styles.header, { borderBottomColor: colors.borderSubtle }]}>
          <Text style={[styles.title, { color: colors.onSurface }]}>Pick users</Text>
          <Pressable onPress={onClose} style={[styles.doneBtn, { backgroundColor: colors.primaryContainer }]}>
            <Text style={[styles.doneText, { color: colors.onPrimaryContainer }]}>
              Done{selectedIds.length > 0 ? ` (${selectedIds.length})` : ''}
            </Text>
          </Pressable>
        </View>

        <View style={[styles.searchWrap, { backgroundColor: colors.surfaceContainer, borderColor: colors.borderSubtle }]}>
          <Ionicons name="search-outline" size={18} color={colors.onSurfaceVariant} />
          <TextInput
            style={[styles.searchInput, { color: colors.onSurface }]}
            placeholder="Search users by ID, email or phone..."
            placeholderTextColor={colors.onSurfaceVariant + '80'}
            value={query}
            onChangeText={setQuery}
            autoCapitalize="none"
            returnKeyType="search"
          />
          {query.length > 0 && (
            <Pressable onPress={() => setQuery('')} hitSlop={8}>
              <Ionicons name="close-circle" size={18} color={colors.onSurfaceVariant} />
            </Pressable>
          )}
        </View>

        {!!error && <Text style={[styles.error, { color: colors.error }]}>{error}</Text>}

        {(loading || searchPending) && allUsers.length === 0 ? (
          <UserRowsSkeleton count={8} />
        ) : (
          <FlatList
            data={allUsers}
            keyExtractor={(u) => String(u.id)}
            contentContainerStyle={[styles.listContent, { paddingBottom: insets.bottom + Spacing.xl }]}
            ItemSeparatorComponent={() => <View style={{ height: Spacing.xs }} />}
            keyboardShouldPersistTaps="handled"
            onEndReachedThreshold={0.4}
            onEndReached={() => {
              if (hasMore && !loadingMore) loadMore();
            }}
            ListEmptyComponent={
              <Text style={[styles.empty, { color: colors.onSurfaceVariant }]}>
                {query.trim() ? 'No users match your search.' : 'No users found.'}
              </Text>
            }
            ListFooterComponent={
              <>
                {loadingMore && <UserRowsSkeleton count={2} />}
                {allUsers.length > 0 && (
                  <Text style={[styles.footer, { color: colors.onSurfaceVariant }]}>
                    {allUsers.length} of {totalCount}{query.trim() ? ' matches' : ' loaded'}
                  </Text>
                )}
              </>
            }
            renderItem={({ item }) => {
              const selected = selectedIds.includes(item.id);
              return (
                <Pressable
                  onPress={() => onToggle(item.id)}
                  style={({ pressed }) => [
                    styles.row,
                    {
                      backgroundColor: selected ? colors.primaryContainer + '1A' : colors.surfaceContainer,
                      borderColor: selected ? colors.primaryContainer : colors.borderSubtle,
                      opacity: pressed ? 0.85 : 1,
                    },
                  ]}
                >
                  <Ionicons
                    name={selected ? 'checkbox' : 'square-outline'}
                    size={22}
                    color={selected ? colors.primaryContainer : colors.onSurfaceVariant}
                  />
                  <View style={styles.rowMain}>
                    <Text style={[styles.rowTitle, { color: colors.onSurface }]} numberOfLines={1}>
                      {item.email ?? item.phone_number ?? `User #${item.id}`}
                    </Text>
                    <Text style={[styles.rowSub, { color: colors.onSurfaceVariant }]} numberOfLines={1}>
                      ID {item.id}
                      {item.phone_number && item.email ? ` · ${item.phone_number}` : ''}
                      {item.is_active ? '' : ' · Inactive'}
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

/** Placeholder rows shaped like the real ones (checkbox, name line, id line)
 *  while the first page — or the next page — is still loading. */
function UserRowsSkeleton({ count }: { count: number }) {
  const { colors } = useTheme();
  return (
    <View style={[styles.skeletonWrap, { gap: Spacing.xs }]}>
      {Array.from({ length: count }).map((_, i) => (
        <View
          key={i}
          style={[styles.row, { backgroundColor: colors.surfaceContainer, borderColor: colors.borderSubtle }]}
        >
          <Skeleton width={22} height={22} borderRadius={6} />
          <View style={styles.rowMain}>
            <Skeleton width={i % 2 === 0 ? '62%' : '48%'} height={14} />
            <Skeleton width={i % 2 === 0 ? '34%' : '40%'} height={11} />
          </View>
        </View>
      ))}
    </View>
  );
}

const styles = StyleSheet.create({
  sheet: { flex: 1 },
  header: {
    flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: Spacing.sm,
    paddingHorizontal: Spacing.gutter, paddingVertical: Spacing.md, borderBottomWidth: StyleSheet.hairlineWidth,
  },
  title: { fontFamily: FontFamily.heading, fontSize: 20, fontWeight: '700', letterSpacing: -0.3 },
  doneBtn: { borderRadius: Radius.full, paddingHorizontal: Spacing.md, paddingVertical: 8 },
  doneText: { fontFamily: FontFamily.body, fontSize: 13, fontWeight: '700' },
  searchWrap: {
    flexDirection: 'row', alignItems: 'center', gap: Spacing.xs,
    marginHorizontal: Spacing.gutter, marginVertical: Spacing.sm,
    borderWidth: 1, borderRadius: Radius.full, paddingHorizontal: Spacing.md, height: 44,
  },
  searchInput: { flex: 1, fontFamily: FontFamily.body, fontSize: 13, height: '100%' },
  error: { marginHorizontal: Spacing.gutter, marginBottom: Spacing.xs, fontFamily: FontFamily.body, fontSize: 12 },
  listContent: { paddingHorizontal: Spacing.gutter },
  skeletonWrap: { paddingHorizontal: Spacing.gutter, paddingVertical: Spacing.xs },
  empty: { fontFamily: FontFamily.body, fontSize: 13, textAlign: 'center', marginTop: Spacing.lg },
  footer: { fontFamily: FontFamily.mono, fontSize: 10, textAlign: 'center', paddingVertical: Spacing.sm, letterSpacing: 0.5 },
  row: { flexDirection: 'row', alignItems: 'center', gap: Spacing.sm, borderWidth: 1, borderRadius: Radius.md, padding: Spacing.sm },
  rowMain: { flex: 1, gap: 2 },
  rowTitle: { fontFamily: FontFamily.body, fontSize: 14, fontWeight: '600' },
  rowSub: { fontFamily: FontFamily.body, fontSize: 11 },
});