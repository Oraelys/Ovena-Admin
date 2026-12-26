/**
 * app/ops/tags/business.tsx
 *
 * Business tag review — GET …/businesses/{id}/tag-suggestions/, then
 * POST …/categories/{id}/tags/ per category.
 *
 * Pick a business (type its ID or Browse), tap Load, and every category of
 * that business appears together with its current and suggested tags, so the
 * whole business can be reviewed in one sitting. Edit each category's tag
 * selection (tap chips, Accept all, Add tag…) and Save it — the backend
 * REPLACES the category's tags with the saved selection. "Save all" commits
 * every edited category in turn.
 *
 * Can also be opened for a given business: /ops/tags/business?businessId=12.
 *
 * ⚠️ The suggestions payload's shape isn't confirmed. It's logged in full
 * (🏷️ in Metro) and parsed leniently (utils/tags.ts → parseBusinessReview);
 * if no category list is found the screen says so and offers the raw
 * response instead of failing.
 */

import { useLocalSearchParams } from 'expo-router';
import React, { useEffect, useMemo, useState } from 'react';
import { ScrollView, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { BusinessIdField } from '@/components/enforcement/pickers';
import {
  Hint,
  PrimaryButton,
  ScreenHeader,
  SecondaryButton,
} from '@/components/enforcement/ui';
import ScreenWrapper from '@/components/ScreenWrapper';
import { Toast } from '@/components/support/Toast';
import { CategoryCard } from '@/components/tags/CategoryCard';
import { RawJsonModal } from '@/components/tags/RawJsonModal';
import { RowSkeletons } from '@/components/tags/Skeletons';
import { FontFamily, Radius, Spacing } from '@/constants/theme';
import { useTheme } from '@/context/ThemeContext';
import { useBusinessTagReview } from '@/hooks/useBusinessTagReview';
import { useToast } from '@/hooks/useToast';
import { toPositiveInt } from '@/utils/enforcement';
import { withAlpha } from '@/utils/format';

export default function BusinessTagReviewScreen() {
  const { colors } = useTheme();
  const insets = useSafeAreaInsets();
  const params = useLocalSearchParams<{ businessId?: string }>();
  const review = useBusinessTagReview();
  const { show, toastProps } = useToast();

  const [businessInput, setBusinessInput] = useState(params.businessId ?? '');
  const [rawOpen, setRawOpen] = useState(false);
  const [savingAll, setSavingAll] = useState(false);

  const businessId = toPositiveInt(businessInput);

  // Opened for a specific business — load it straight away.
  const { load } = review;
  useEffect(() => {
    const id = toPositiveInt(params.businessId ?? '');
    if (id) load(id);
  }, [params.businessId, load]);

  const { isDirty } = review;
  const categories = useMemo(() => review.parsed?.categories ?? [], [review.parsed]);
  const dirtyCategories = useMemo(
    () => categories.filter((c) => isDirty(c.key) && c.id !== null),
    [categories, isDirty],
  );

  const saveAll = async () => {
    setSavingAll(true);
    const total = dirtyCategories.length;
    const done = await review.saveMany(dirtyCategories);
    setSavingAll(false);
    show(done === total ? `Saved ${done} categor${done === 1 ? 'y' : 'ies'}` : `Saved ${done} of ${total} — see the error below`);
  };

  const busy = review.savingKey !== null || savingAll;

  return (
    <ScreenWrapper>
      <ScreenHeader
        title="Business tag review"
        subtitle={review.parsed?.businessName ?? (review.businessId ? `Business #${review.businessId}` : 'Pick a business to review')}
        actionLabel={review.raw !== null ? 'Raw' : undefined}
        actionIcon="code-slash-outline"
        onAction={review.raw !== null ? () => setRawOpen(true) : undefined}
      />

      <ScrollView
        contentContainerStyle={[styles.content, { paddingBottom: insets.bottom + Spacing.xl }]}
        keyboardShouldPersistTaps="handled"
        showsVerticalScrollIndicator={false}
      >
        <View style={styles.picker}>
          <BusinessIdField
            label="Business"
            value={businessInput}
            onChange={setBusinessInput}
            hint="Type an ID or tap Browse, then Load."
          />
          <View style={{ flexDirection: 'row' }}>
            <PrimaryButton
              label={review.businessId === businessId && review.parsed ? 'Reload' : 'Load suggestions'}
              onPress={() => businessId && review.load(businessId)}
              loading={review.loading}
              disabled={!businessId || busy}
            />
          </View>
        </View>

        {review.loading && categories.length === 0 && <RowSkeletons count={3} />}

        {!!review.error && !review.loading && (
          <View style={[styles.notice, { borderColor: colors.error, backgroundColor: withAlpha(colors.error, '14') }]}>
            <Text style={[styles.noticeText, { color: colors.error }]}>{review.error}</Text>
          </View>
        )}

        {review.parsed && !review.loading && !review.parsed.recognised && (
          <View style={[styles.notice, { borderColor: colors.borderSubtle, backgroundColor: colors.surfaceContainer }]}>
            <Text style={[styles.noticeTitle, { color: colors.onSurface }]}>Couldn&apos;t read the response layout</Text>
            <Text style={[styles.noticeText, { color: colors.onSurfaceVariant }]}>
              The server answered, but no list of categories was found in it. The full response is in the Metro
              console (🏷️ business … tag-suggestions) — send it over and this screen can be matched to it.
            </Text>
            <View style={{ flexDirection: 'row' }}>
              <SecondaryButton label="View raw response" icon="code-slash-outline" onPress={() => setRawOpen(true)} />
            </View>
          </View>
        )}

        {review.parsed?.recognised && !review.loading && categories.length === 0 && (
          <Text style={[styles.empty, { color: colors.onSurfaceVariant }]}>This business has no categories to tag.</Text>
        )}

        {categories.length > 0 && (
          <>
            <View style={styles.summary}>
              <Text style={[styles.summaryText, { color: colors.onSurfaceVariant }]}>
                {categories.length} categor{categories.length === 1 ? 'y' : 'ies'}
                {dirtyCategories.length > 0 ? ` · ${dirtyCategories.length} with unsaved changes` : ''}
              </Text>
              {dirtyCategories.length > 1 && (
                <PrimaryButton label={`Save all (${dirtyCategories.length})`} onPress={saveAll} loading={savingAll} disabled={busy && !savingAll} />
              )}
            </View>

            {categories.map((cat) => (
              <CategoryCard
                key={cat.key}
                category={cat}
                selectedIds={review.selected[cat.key] ?? []}
                savedIds={review.savedIds(cat.key)}
                saving={review.savingKey === cat.key}
                disabled={busy && review.savingKey !== cat.key}
                error={review.saveErrors[cat.key] || null}
                onToggle={(id) => review.toggle(cat.key, id)}
                onAcceptAll={() => review.acceptSuggestions(cat)}
                onReset={() => review.reset(cat.key)}
                onSave={async () => {
                  if (await review.saveCategory(cat)) show(`Saved "${cat.name}"`);
                }}
              />
            ))}
            <Hint>Saving a category replaces its tags with the selection shown — tags not shown are removed.</Hint>
          </>
        )}
      </ScrollView>

      <RawJsonModal
        visible={rawOpen}
        title="Tag suggestions — raw response"
        data={review.raw}
        onClose={() => setRawOpen(false)}
      />
      <Toast {...toastProps} />
    </ScreenWrapper>
  );
}

const styles = StyleSheet.create({
  content: { paddingHorizontal: Spacing.gutter, paddingTop: Spacing.md, gap: Spacing.md },
  picker: { gap: Spacing.xs },
  summary: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: Spacing.sm },
  summaryText: { flex: 1, fontFamily: FontFamily.body, fontSize: 12 },
  notice: { borderWidth: 1, borderRadius: Radius.md, padding: Spacing.sm, gap: Spacing.xs },
  noticeTitle: { fontFamily: FontFamily.heading, fontSize: 14, fontWeight: '700' },
  noticeText: { fontFamily: FontFamily.body, fontSize: 12, lineHeight: 17 },
  empty: { fontFamily: FontFamily.body, fontSize: 13, textAlign: 'center', marginTop: Spacing.lg },
});
