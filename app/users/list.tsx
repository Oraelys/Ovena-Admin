/**
 * app/users/list.tsx
 *
 * All Users — ONE searchable, filterable, paginated list backed by
 * GET /api/admin/users/ via useAdminUsers. This used to BE the Users tab;
 * the tab (app/(tabs)/users.tsx) is now a hub linking here, to the Support
 * Hub and to Driver Management.
 *
 * Role filter chips (All / Customer / Driver / Business Admin / ...) filter
 * the pages loaded so far — see useAdminUsers.ts for why (no confirmed
 * server-side ?role= param) and for the capped auto-load that tops up thin
 * results. Search is applied ON TOP of the role filter and also covers
 * loaded users only.
 *
 * Status changes made on a detail screen (PATCH users/{id}/status/) are
 * merged over the cached rows via utils/userStatusOverrides so the list
 * shows the new Active/Inactive state immediately. Pull-to-refresh
 * re-fetches from the server and clears those overrides.
 */

import React, { useState, useMemo, useCallback } from 'react';
import {
  View, Text, FlatList, Pressable, TextInput, StyleSheet, ActivityIndicator, RefreshControl,
} from 'react-native';
import { router, Stack } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import ScreenWrapper from '@/components/ScreenWrapper';
import { useTheme } from '@/context/ThemeContext';
import { Spacing, Radius, FontFamily } from '@/constants/theme';
import { AdminAppUser } from '@/types/appData';
import { useAdminUsers } from '@/hooks/useAdminUsers';
import { normalizeRole, ROLE_LABEL, ROLE_ACCENT, NormalizedRole } from '@/utils/roles';
import { clearUserActiveOverrides, useUserActiveOverrides } from '@/utils/userStatusOverrides';

export default function UsersListScreen() {
  const { colors } = useTheme();
  const insets = useSafeAreaInsets();
  const [query, setQuery] = useState('');

  const {
    users, allUsers, totalCount, roleFilter, setRoleFilter, roleTabs,
    loading, loadingMore, error, hasMore, loadMore, refresh,
  } = useAdminUsers();
  const overrides = useUserActiveOverrides();

  const roleFilterActive = roleFilter !== 'all';
  const activeTabLabel = roleTabs.find((t) => t.key === roleFilter)?.label ?? roleFilter;

  // Merge any status changes made this session over the cached rows.
  const usersWithOverrides = useMemo(
    () =>
      users.map((u) => {
        const o = overrides.get(String(u.id));
        return o === undefined ? u : { ...u, is_active: o };
      }),
    [users, overrides],
  );

  const filtered = useMemo(() => {
    if (!query.trim()) return usersWithOverrides;
    const q = query.toLowerCase();
    return usersWithOverrides.filter((u) => {
      const roleLabels = u.roles.map((r) => ROLE_LABEL[normalizeRole(r) as NormalizedRole] ?? r).join(' ');
      return (
        String(u.id).includes(q) ||
        (u.email ?? '').toLowerCase().includes(q) ||
        (u.phone_number ?? '').toLowerCase().includes(q) ||
        roleLabels.toLowerCase().includes(q)
      );
    });
  }, [usersWithOverrides, query]);

  const handleRefresh = useCallback(() => {
    clearUserActiveOverrides();
    refresh();
  }, [refresh]);

  const renderFooter = useCallback(() => {
    if (!loadingMore) return null;
    return (
      <View style={styles.footerLoader}>
        <ActivityIndicator color={colors.primaryContainer} />
      </View>
    );
  }, [loadingMore, colors.primaryContainer]);

  return (
    <ScreenWrapper>
      <Stack.Screen options={{ title: 'All Users' }} />

      <View style={styles.body}>
        <View style={[styles.searchWrap, { backgroundColor: colors.surfaceContainer, borderColor: colors.borderSubtle }]}>
          <Ionicons name="search-outline" size={18} color={colors.onSurfaceVariant} />
          <TextInput
            style={[styles.searchInput, { color: colors.onSurface }]}
            placeholder="Search loaded users by ID, email, phone, or role..."
            placeholderTextColor={colors.onSurfaceVariant + '80'}
            value={query}
            onChangeText={setQuery}
            returnKeyType="search"
          />
          {query.length > 0 && (
            <Pressable onPress={() => setQuery('')} hitSlop={8}>
              <Ionicons name="close-circle" size={18} color={colors.onSurfaceVariant} />
            </Pressable>
          )}
        </View>

        {/* ── Role filter chips (same look as Support Hub's owner-role chips) ── */}
        <FlatList
          data={roleTabs}
          keyExtractor={(t) => t.key}
          horizontal
          showsHorizontalScrollIndicator={false}
          style={styles.chipList}
          contentContainerStyle={styles.chipRow}
          renderItem={({ item: tab }) => {
            const active = roleFilter === tab.key;
            return (
              <Pressable
                onPress={() => setRoleFilter(tab.key)}
                style={[
                  styles.chip,
                  { borderColor: colors.borderSubtle, backgroundColor: colors.surfaceContainer },
                  active && { backgroundColor: colors.primaryContainer, borderColor: colors.primaryContainer },
                ]}
              >
                <Text
                  style={[
                    styles.chipText,
                    { color: active ? colors.onPrimaryContainer : colors.onSurfaceVariant },
                  ]}
                >
                  {tab.label}
                </Text>
              </Pressable>
            );
          }}
        />

        {!!error && (
          <Text style={{ color: colors.error, marginHorizontal: Spacing.gutter, marginBottom: Spacing.sm }}>
            {error}
          </Text>
        )}

        {loading && allUsers.length === 0 ? (
          <View style={styles.loadingState}>
            <ActivityIndicator color={colors.primaryContainer} />
          </View>
        ) : (
          <FlatList
            data={filtered}
            keyExtractor={(u) => String(u.id)}
            style={styles.list}
            contentContainerStyle={[styles.listContent, { paddingBottom: insets.bottom + Spacing.xl }]}
            ItemSeparatorComponent={() => <View style={{ height: Spacing.sm }} />}
            refreshControl={
              <RefreshControl refreshing={loading && allUsers.length > 0} onRefresh={handleRefresh} />
            }
            onEndReachedThreshold={0.4}
            onEndReached={() => {
              // Don't auto-page while searching — more data arriving
              // off-screen wouldn't change the visible (searched) results.
              // A role filter, by contrast, SHOULD keep paging: matches
              // for it may live on pages that haven't loaded yet.
              if (!query.trim() && hasMore && !loadingMore) loadMore();
            }}
            ListEmptyComponent={
              <Text style={[styles.emptyText, { color: colors.onSurfaceVariant }]}>
                {query.trim()
                  ? 'No loaded users match your search.'
                  : roleFilterActive
                    ? loadingMore || hasMore
                      ? `No ${activeTabLabel.toLowerCase()} users in the pages loaded so far.`
                      : `No ${activeTabLabel.toLowerCase()} users found.`
                    : 'No users found.'}
              </Text>
            }
            ListFooterComponent={
              <>
                {renderFooter()}
                {!query.trim() && (
                  <Text style={[styles.countFooter, { color: colors.onSurfaceVariant }]}>
                    {roleFilterActive
                      ? `${users.length} ${activeTabLabel.toLowerCase()} in ${allUsers.length} of ${totalCount} loaded`
                      : `Showing ${allUsers.length} of ${totalCount}`}
                  </Text>
                )}
              </>
            }
            renderItem={({ item }) => <UserRow user={item} colors={colors} />}
          />
        )}
      </View>
    </ScreenWrapper>
  );
}

function UserRow({ user, colors }: { user: AdminAppUser; colors: ReturnType<typeof useTheme>['colors'] }) {
  const normalizedRoles = user.roles.map((r) => normalizeRole(r) as NormalizedRole);

  return (
    <Pressable
      onPress={() => router.push({ pathname: '/users/detail/[userId]', params: { userId: String(user.id) } })}
      style={({ pressed }) => [
        styles.row,
        { backgroundColor: colors.surfaceContainer, borderColor: colors.borderSubtle, opacity: pressed ? 0.85 : 1 },
      ]}
    >
      <View style={[styles.avatar, { backgroundColor: colors.surfaceContainerHigh }]}>
        <Ionicons name="person-outline" size={18} color={colors.onSurfaceVariant} />
      </View>
      <View style={styles.rowMain}>
        <Text style={[styles.rowTitle, { color: colors.onSurface }]} numberOfLines={1}>
          {user.email ?? user.phone_number ?? `User #${user.id}`}
        </Text>
        <Text style={[styles.rowSubtitle, { color: colors.onSurfaceVariant }]} numberOfLines={1}>
          {user.phone_number ?? 'No phone on file'} ·{' '}
          <Text style={!user.is_active ? { color: colors.error, fontWeight: '700' } : undefined}>
            {user.is_active ? 'Active' : 'Inactive'}
          </Text>
        </Text>
        <View style={styles.badgeRow}>
          {normalizedRoles.length === 0 ? (
            <View style={[styles.badge, { backgroundColor: colors.secondaryContainer }]}>
              <Text style={[styles.badgeText, { color: colors.onSecondaryContainer }]}>No role</Text>
            </View>
          ) : (
            normalizedRoles.map((role) => {
              const accent =
                ROLE_ACCENT[role] === 'success' ? colors.success :
                ROLE_ACCENT[role] === 'lava'    ? colors.primaryContainer :
                colors.onSurfaceVariant;
              return (
                <View key={role} style={[styles.badge, { backgroundColor: accent + '22' }]}>
                  <Text style={[styles.badgeText, { color: accent }]}>{ROLE_LABEL[role] ?? role}</Text>
                </View>
              );
            })
          )}
        </View>
      </View>
      <Ionicons name="chevron-forward" size={16} color={colors.onSurfaceVariant} />
    </Pressable>
  );
}

const styles = StyleSheet.create({
  body: { flex: 1 },
  searchWrap: {
    flexDirection: 'row', alignItems: 'center', gap: Spacing.xs,
    marginHorizontal: Spacing.gutter, marginTop: Spacing.xs, marginBottom: Spacing.sm,
    borderWidth: 1, borderRadius: Radius.full,
    paddingHorizontal: Spacing.md, height: 44,
  },
  searchInput: { flex: 1, fontFamily: FontFamily.body, fontSize: 13, height: '100%' },
  chipList: { flexGrow: 0, marginBottom: Spacing.sm },
  chipRow: { gap: 8, paddingHorizontal: Spacing.gutter },
  chip: {
    paddingVertical: 8, paddingHorizontal: 14, borderRadius: 16,
    borderWidth: 1, alignItems: 'center', justifyContent: 'center',
  },
  chipText: { fontFamily: FontFamily.mono, fontSize: 12, fontWeight: '500', letterSpacing: 0.3 },
  list: { flex: 1 },
  listContent: { paddingHorizontal: Spacing.gutter, gap: Spacing.sm, flexGrow: 1 },
  loadingState: { flex: 1, alignItems: 'center', justifyContent: 'center' },
  emptyText: { fontFamily: FontFamily.body, fontSize: 13, textAlign: 'center', marginTop: Spacing.lg },
  footerLoader: { paddingVertical: Spacing.md },
  countFooter: {
    fontFamily: FontFamily.mono, fontSize: 10, textAlign: 'center',
    paddingVertical: Spacing.sm, letterSpacing: 0.5,
  },
  row: {
    flexDirection: 'row', alignItems: 'center', gap: Spacing.sm,
    borderRadius: Radius.lg, borderWidth: 1, padding: Spacing.sm,
  },
  avatar: { width: 40, height: 40, borderRadius: Radius.full, alignItems: 'center', justifyContent: 'center' },
  rowMain: { flex: 1, gap: 4 },
  rowTitle: { fontFamily: FontFamily.heading, fontSize: 14, fontWeight: '700' },
  rowSubtitle: { fontFamily: FontFamily.body, fontSize: 12 },
  badgeRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 4, marginTop: 2 },
  badge: { paddingHorizontal: 8, paddingVertical: 2, borderRadius: Radius.full },
  badgeText: { fontFamily: FontFamily.body, fontSize: 10, fontWeight: '700' },
});