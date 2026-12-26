/**
 * components/tags/Skeletons.tsx
 *
 * Placeholder rows shown while a tags list is loading its first page, a new
 * search's results, or the next page. Shaped like the real rows
 * (components/enforcement/ui → RecordRow) so the list doesn't jump.
 */

import React from 'react';
import { StyleSheet, View } from 'react-native';

import { Skeleton } from '@/components/Skeleton';
import { Radius, Spacing } from '@/constants/theme';
import { useTheme } from '@/context/ThemeContext';

/** Full-width rows like RecordRow: left edge, two text lines, a pill. */
export function RowSkeletons({ count = 6 }: { count?: number }) {
  const { colors } = useTheme();
  return (
    <View style={{ gap: Spacing.sm }}>
      {Array.from({ length: count }).map((_, i) => (
        <View
          key={i}
          style={[styles.row, { backgroundColor: colors.surfaceContainer, borderColor: colors.borderSubtle }]}
        >
          <View style={[styles.edge, { backgroundColor: colors.borderSubtle }]} />
          <View style={styles.main}>
            <Skeleton width={i % 2 === 0 ? '55%' : '40%'} height={14} />
            <Skeleton width={i % 2 === 0 ? '35%' : '50%'} height={11} />
            <Skeleton width={64} height={16} borderRadius={Radius.full} />
          </View>
        </View>
      ))}
    </View>
  );
}

/** Compact rows for the picker modals (checkbox + two lines). */
export function PickerRowSkeletons({ count = 8 }: { count?: number }) {
  const { colors } = useTheme();
  return (
    <View style={{ gap: Spacing.xs, paddingHorizontal: Spacing.gutter }}>
      {Array.from({ length: count }).map((_, i) => (
        <View
          key={i}
          style={[styles.pickerRow, { backgroundColor: colors.surfaceContainer, borderColor: colors.borderSubtle }]}
        >
          <Skeleton width={22} height={22} borderRadius={6} />
          <View style={{ flex: 1, gap: 6 }}>
            <Skeleton width={i % 2 === 0 ? '58%' : '44%'} height={14} />
            <Skeleton width={i % 2 === 0 ? '30%' : '38%'} height={11} />
          </View>
        </View>
      ))}
    </View>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'center', borderWidth: 1, borderRadius: Radius.lg, overflow: 'hidden' },
  edge: { width: 5, alignSelf: 'stretch' },
  main: { flex: 1, gap: 7, paddingVertical: Spacing.sm, paddingHorizontal: Spacing.sm },
  pickerRow: {
    flexDirection: 'row', alignItems: 'center', gap: Spacing.sm,
    borderWidth: 1, borderRadius: Radius.lg, padding: Spacing.sm,
  },
});
