/**
 * components/users/StatusReasonNote.tsx
 *
 * Shows the reason typed with the last status change for a user. Renders
 * nothing when there's no note, the reason is empty, or the note no longer
 * matches the account's CURRENT is_active (e.g. someone else changed it).
 *
 * Source: utils/userStatusNotes.ts — device-local until the backend returns
 * the reason on the user detail response. Hence the "Saved on this device"
 * footer, so it's never mistaken for a server-confirmed audit record.
 */

import { Ionicons } from '@expo/vector-icons';
import React from 'react';
import { StyleSheet, Text, View } from 'react-native';

import { FontFamily, Radius, Spacing } from '@/constants/theme';
import { useTheme } from '@/context/ThemeContext';
import { useUserStatusNote } from '@/utils/userStatusNotes';

export function StatusReasonNote({
  userId,
  isActive,
}: {
  userId: number | string;
  /** The account's current status, from the screen's own data. */
  isActive: boolean;
}) {
  const { colors } = useTheme();
  const note = useUserStatusNote(userId);

  if (!note || !note.reason || note.isActive !== isActive) return null;

  const accent = isActive ? colors.onSurfaceVariant : colors.error;
  const when = new Date(note.at).toLocaleString();

  return (
    <View
      style={[
        styles.box,
        { backgroundColor: accent + '12', borderColor: accent + '40' },
      ]}
    >
      <View style={styles.headerRow}>
        <Ionicons name="chatbox-ellipses-outline" size={14} color={accent} />
        <Text style={[styles.label, { color: accent }]}>
          {isActive ? 'Reason for last status change' : 'Reason this account is inactive'}
        </Text>
      </View>
      <Text style={[styles.reason, { color: colors.onSurface }]} selectable>
        {note.reason}
      </Text>
      <Text style={[styles.meta, { color: colors.onSurfaceVariant }]}>Saved on this device · {when}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  box: {
    borderWidth: 1,
    borderRadius: Radius.md,
    padding: Spacing.sm,
    gap: 4,
    marginTop: Spacing.xs,
  },
  headerRow: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  label: { fontFamily: FontFamily.body, fontSize: 11, fontWeight: '700' },
  reason: { fontFamily: FontFamily.body, fontSize: 13, lineHeight: 18 },
  meta: { fontFamily: FontFamily.body, fontSize: 10 },
});