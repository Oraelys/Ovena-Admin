/**
 * components/home/SegmentedBar.tsx
 *
 * A single horizontal bar split into proportional segments. Pure Views —
 * no SVG dependency. Used for the revenue split, order completion, rider
 * fleet and order pipeline on the home dashboard.
 *
 * `total` (optional) is the value the FULL bar represents. If it's larger
 * than the sum of the segments, the remainder shows as empty track — e.g.
 * 118 completed of 142 orders, or 28 online of 85 riders. If it's smaller
 * than the sum (inconsistent data), the segments win and nothing breaks.
 */

import React from 'react';
import { StyleSheet, View } from 'react-native';

export interface BarSegment {
  key: string;
  value: number;
  color: string;
}

interface SegmentedBarProps {
  segments: BarSegment[];
  total?: number;
  trackColor: string;
  height?: number;
}

export function SegmentedBar({ segments, total, trackColor, height = 10 }: SegmentedBarProps) {
  const live = segments.filter((s) => s.value > 0);
  const sum = live.reduce((acc, s) => acc + s.value, 0);
  const remainder = Math.max(total ?? sum, sum) - sum;

  return (
    <View
      style={[
        styles.track,
        { height, borderRadius: height / 2, backgroundColor: trackColor },
      ]}
    >
      {live.map((s) => (
        <View key={s.key} style={{ flex: s.value, backgroundColor: s.color }} />
      ))}
      {remainder > 0 && <View style={{ flex: remainder }} />}
    </View>
  );
}

const styles = StyleSheet.create({
  track: {
    flexDirection: 'row',
    overflow: 'hidden',
    gap: 2,
  },
});