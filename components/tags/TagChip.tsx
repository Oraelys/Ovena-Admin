/**
 * components/tags/TagChip.tsx
 *
 * One tag as a tappable pill. The look says what tapping will do:
 *
 *   kept       a tag the category has and keeps      → tap to REMOVE it
 *   added      a tag the admin just added            → tap to take it back out
 *   removed    a tag that will be removed (struck)   → tap to KEEP it again
 *   suggested  a suggestion not applied yet (outline)→ tap to ADD it
 *   disabled   shown but can't be saved (no id sent) → not tappable
 */

import { Ionicons } from '@expo/vector-icons';
import React from 'react';
import { Pressable, StyleSheet, Text } from 'react-native';

import { FontFamily, Radius } from '@/constants/theme';
import { useTheme } from '@/context/ThemeContext';
import { withAlpha } from '@/utils/format';

export type TagChipTone = 'kept' | 'added' | 'removed' | 'suggested' | 'disabled';

export function TagChip({
  label, tone, score, onPress,
}: {
  label: string;
  tone: TagChipTone;
  /** 0–1 similarity for a suggestion; shown as a percentage. */
  score?: number;
  onPress?: () => void;
}) {
  const { colors } = useTheme();

  const palette = {
    kept: { bg: colors.surfaceContainerHigh, border: colors.borderSubtle, fg: colors.onSurface, icon: 'close' as const },
    added: { bg: withAlpha(colors.primaryContainer, '26'), border: colors.primaryContainer, fg: colors.primaryContainer, icon: 'add' as const },
    removed: { bg: withAlpha(colors.error, '14'), border: colors.error, fg: colors.error, icon: 'arrow-undo' as const },
    suggested: { bg: 'transparent', border: colors.primaryContainer, fg: colors.primaryContainer, icon: 'add' as const },
    disabled: { bg: 'transparent', border: colors.borderSubtle, fg: colors.onSurfaceVariant, icon: null },
  }[tone];

  const pct = typeof score === 'number' && score >= 0 && score <= 1 ? ` ${Math.round(score * 100)}%` : '';

  return (
    <Pressable
      onPress={onPress}
      disabled={tone === 'disabled' || !onPress}
      style={({ pressed }) => [
        styles.chip,
        { backgroundColor: palette.bg, borderColor: palette.border, opacity: pressed ? 0.8 : 1 },
        tone === 'suggested' && { borderStyle: 'dashed' },
      ]}
    >
      {!!palette.icon && <Ionicons name={palette.icon} size={13} color={palette.fg} />}
      <Text
        style={[styles.text, { color: palette.fg }, tone === 'removed' && { textDecorationLine: 'line-through' }]}
        numberOfLines={1}
      >
        {label}{pct}
      </Text>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  chip: {
    flexDirection: 'row', alignItems: 'center', gap: 5, borderWidth: 1,
    borderRadius: Radius.full, paddingVertical: 6, paddingHorizontal: 11, maxWidth: '100%',
  },
  text: { fontFamily: FontFamily.body, fontSize: 12, fontWeight: '600', flexShrink: 1 },
});
