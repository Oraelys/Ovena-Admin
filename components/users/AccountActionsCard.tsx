/**
 * components/users/AccountActionsCard.tsx
 *
 * Drop-in "Account" card for any screen that can name a USER id:
 *   - shows the real account (label, id, Active/Inactive pill)
 *   - shows the saved reason for the last status change
 *     (<StatusReasonNote> — device-local, see utils/userStatusNotes.ts)
 *   - Reset Password → POST  /api/admin/users/{id}/reset-password/
 *   - Change Status  → PATCH /api/admin/users/{id}/status/
 *     (popup: "Account active" switch, then the reason)
 *
 * It fetches the real account itself (hooks/useAccountUser), so the status
 * switch always starts from the server's current is_active — not from
 * whatever mock/cached data the host screen displays.
 *
 * Pass `userId={null}` when the screen has no linked user; the card then
 * shows `emptyMessage` instead of any actions.
 *
 * After a successful status change it records the new value in
 * utils/userStatusOverrides so the Users tab list reflects it immediately.
 */

import { Ionicons } from '@expo/vector-icons';
import React, { useState } from 'react';
import { ActivityIndicator, Pressable, StyleSheet, Text, View } from 'react-native';

import { StatusReasonNote } from '@/components/users/StatusReasonNote';
import { ResetPasswordModal, UserStatusModal } from '@/components/users/UserActionModals';
import { FontFamily, Radius, Spacing } from '@/constants/theme';
import { useTheme } from '@/context/ThemeContext';
import { useAccountUser } from '@/hooks/useAccountUser';
import { setUserActiveOverride } from '@/utils/userStatusOverrides';

export function AccountActionsCard({
  userId,
  title = 'Account',
  emptyMessage = 'No linked user account.',
}: {
  userId: number | string | null | undefined;
  title?: string;
  emptyMessage?: string;
}) {
  const { colors } = useTheme();
  const { user, loading, error, reload, applyActive } = useAccountUser(userId);
  const [resetVisible, setResetVisible] = useState(false);
  const [statusVisible, setStatusVisible] = useState(false);

  const handleChanged = (next: boolean) => {
    applyActive(next);
    if (user) setUserActiveOverride(user.id, next);
  };

  const label = user ? (user.email ?? user.phone_number ?? `User #${user.id}`) : '';

  return (
    <View style={[styles.card, { backgroundColor: colors.surfaceContainer, borderColor: colors.borderSubtle }]}>
      <Text style={[styles.sectionTitle, { color: colors.onSurfaceVariant }]}>{title}</Text>

      {userId == null || userId === '' ? (
        <Text style={[styles.subtle, { color: colors.onSurfaceVariant }]}>{emptyMessage}</Text>
      ) : loading && !user ? (
        <ActivityIndicator color={colors.primaryContainer} style={styles.loader} />
      ) : error && !user ? (
        <View style={styles.errorBlock}>
          <Text style={[styles.subtle, { color: colors.error }]}>{error}</Text>
          <Pressable onPress={reload} hitSlop={8}>
            <Text style={[styles.retry, { color: colors.primaryContainer }]}>Retry</Text>
          </Pressable>
        </View>
      ) : user ? (
        <>
          <Text style={[styles.label, { color: colors.onSurface }]} numberOfLines={1}>
            {label}
          </Text>
          <View style={styles.pillRow}>
            <View
              style={[
                styles.pill,
                { backgroundColor: user.is_active ? colors.success + '33' : colors.errorContainer },
              ]}
            >
              <Text
                style={[
                  styles.pillText,
                  { color: user.is_active ? colors.success : colors.onErrorContainer },
                ]}
              >
                {user.is_active ? 'Active' : 'Inactive'}
              </Text>
            </View>
            <Text style={[styles.subtle, { color: colors.onSurfaceVariant }]}>ID {user.id}</Text>
          </View>

          <StatusReasonNote userId={user.id} isActive={user.is_active} />

          <View style={[styles.divider, { backgroundColor: colors.divider }]} />
          <View style={styles.actionsGrid}>
            <AccountButton
              label="Reset Password"
              icon="key-outline"
              onPress={() => setResetVisible(true)}
              colors={colors}
            />
            <AccountButton
              label="Change Status"
              icon="toggle-outline"
              onPress={() => setStatusVisible(true)}
              colors={colors}
            />
          </View>

          <ResetPasswordModal
            visible={resetVisible}
            userId={user.id}
            userLabel={label}
            onClose={() => setResetVisible(false)}
          />
          <UserStatusModal
            visible={statusVisible}
            userId={user.id}
            userLabel={label}
            isActive={user.is_active}
            onClose={() => setStatusVisible(false)}
            onChanged={handleChanged}
          />
        </>
      ) : null}
    </View>
  );
}

function AccountButton({
  label,
  icon,
  onPress,
  colors,
}: {
  label: string;
  icon: keyof typeof Ionicons.glyphMap;
  onPress: () => void;
  colors: ReturnType<typeof useTheme>['colors'];
}) {
  return (
    <Pressable
      onPress={onPress}
      style={({ pressed }) => [
        styles.actionBtn,
        { backgroundColor: colors.surfaceContainerHigh, borderColor: colors.borderSubtle, opacity: pressed ? 0.8 : 1 },
      ]}
    >
      <Ionicons name={icon} size={16} color={colors.onSurface} />
      <Text style={[styles.actionLabel, { color: colors.onSurface }]}>{label}</Text>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  card: { borderRadius: Radius.lg, borderWidth: 1, padding: Spacing.md, gap: Spacing.xs },
  sectionTitle: {
    fontFamily: FontFamily.body,
    fontSize: 11,
    fontWeight: '700',
    textTransform: 'uppercase',
    letterSpacing: 0.5,
  },
  label: { fontFamily: FontFamily.heading, fontSize: 15, fontWeight: '700' },
  subtle: { fontFamily: FontFamily.body, fontSize: 12 },
  loader: { paddingVertical: Spacing.sm },
  errorBlock: { gap: Spacing.xs },
  retry: { fontFamily: FontFamily.body, fontSize: 13, fontWeight: '700' },
  pillRow: { flexDirection: 'row', alignItems: 'center', gap: Spacing.sm },
  pill: { paddingHorizontal: Spacing.sm, paddingVertical: 4, borderRadius: Radius.full },
  pillText: { fontFamily: FontFamily.body, fontSize: 11, fontWeight: '700' },
  divider: { height: 1, marginVertical: Spacing.sm },
  actionsGrid: { flexDirection: 'row', flexWrap: 'wrap', gap: Spacing.sm },
  actionBtn: {
    flexBasis: '47%',
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    borderRadius: Radius.md,
    borderWidth: 1,
    padding: Spacing.sm,
  },
  actionLabel: { fontFamily: FontFamily.body, fontSize: 12, fontWeight: '600' },
});