/**
 * app/ops/tags/index.tsx
 *
 * Food classification hub (Ops → Food Classification). Four destinations:
 *
 *   Business tag review   → /ops/tags/business      review one business's categories
 *   New tag suggestions   → /ops/tags/suggestions   names in use that no tag covers yet
 *   Global tags           → /ops/tags/global-tags   the tag library
 *   Tag groups            → /ops/tags/groups        organise tags into groups
 *
 * Nothing is fetched here — each screen loads its own data when opened.
 */

import { Ionicons } from '@expo/vector-icons';
import { router } from 'expo-router';
import React from 'react';
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { ScreenHeader } from '@/components/enforcement/ui';
import ScreenWrapper from '@/components/ScreenWrapper';
import { FontFamily, Spacing } from '@/constants/theme';
import { useTheme } from '@/context/ThemeContext';

const TILES: {
  icon: keyof typeof Ionicons.glyphMap;
  title: string;
  subtitle: string;
  path: string;
}[] = [
  {
    icon: 'storefront-outline',
    title: 'Business tag review',
    subtitle: "Review every category of one business — current and suggested tags — and save the final set",
    path: '/ops/tags/business',
  },
  {
    icon: 'bulb-outline',
    title: 'New tag suggestions',
    subtitle: 'Category names in real use that no tag covers yet, clustered and ranked by usage',
    path: '/ops/tags/suggestions',
  },
  {
    icon: 'pricetags-outline',
    title: 'Global tags',
    subtitle: 'The tag library — create, rename, group and delete tags',
    path: '/ops/tags/global-tags',
  },
  {
    icon: 'albums-outline',
    title: 'Tag groups',
    subtitle: 'Organise tags into groups, with an image for each',
    path: '/ops/tags/groups',
  },
];

export default function TagsHubScreen() {
  const { colors } = useTheme();
  const insets = useSafeAreaInsets();

  return (
    <ScreenWrapper>
      <ScreenHeader title="Food classification" subtitle="Tags, groups and category tagging" />

      <ScrollView
        contentContainerStyle={{ paddingTop: Spacing.md, paddingBottom: insets.bottom + Spacing.xl }}
        showsVerticalScrollIndicator={false}
      >
        <View style={[styles.list, { borderBottomColor: colors.borderSubtle }]}>
          {TILES.map((t) => (
            <Pressable
              key={t.path}
              onPress={() => router.push(t.path as any)}
              style={({ pressed }) => [
                styles.row,
                { borderTopColor: colors.borderSubtle, backgroundColor: pressed ? colors.surfaceContainer : 'transparent' },
              ]}
            >
              <View style={[styles.iconWrap, { backgroundColor: colors.surfaceContainer, borderColor: colors.borderSubtle }]}>
                <Ionicons name={t.icon} size={22} color={colors.onSurface} />
              </View>
              <View style={styles.body}>
                <Text style={[styles.title, { color: colors.onSurface }]}>{t.title}</Text>
                <Text style={[styles.subtitle, { color: colors.onSurfaceVariant }]} numberOfLines={3}>
                  {t.subtitle}
                </Text>
              </View>
              <Ionicons name="chevron-forward" size={18} color={colors.onSurfaceVariant} />
            </Pressable>
          ))}
        </View>
      </ScrollView>
    </ScreenWrapper>
  );
}

const styles = StyleSheet.create({
  list: { borderBottomWidth: StyleSheet.hairlineWidth },
  row: {
    flexDirection: 'row', alignItems: 'center', gap: Spacing.md,
    paddingHorizontal: Spacing.gutter, paddingVertical: Spacing.lg, borderTopWidth: StyleSheet.hairlineWidth,
  },
  iconWrap: { width: 46, height: 46, borderRadius: 23, borderWidth: 1, alignItems: 'center', justifyContent: 'center' },
  body: { flex: 1, gap: 3 },
  title: { fontFamily: FontFamily.heading, fontSize: 18, fontWeight: '700', letterSpacing: -0.3 },
  subtitle: { fontFamily: FontFamily.body, fontSize: 12, lineHeight: 17 },
});
