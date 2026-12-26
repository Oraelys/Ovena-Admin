/**
 * components/tags/CategoryCard.tsx
 *
 * One business category in the tag review. Shows the working selection as
 * chips and lets the admin edit it before committing:
 *
 *   kept / added / removed chips   the selection vs. what the server has
 *   dashed "suggested" chips       tap to add (or "Accept all")
 *   Add tag…                       any other GlobalTag, via the tag picker
 *   Reset / Save                   Save POSTs the WHOLE selection — the
 *                                  backend replaces the category's tags with
 *                                  it, so anything not shown here is removed.
 *
 * Emptying a category that has tags asks for one more tap first.
 * All state lives in useBusinessTagReview; this component is presentation.
 */

import React, { useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';

import { ErrorText, Hint, PrimaryButton, SecondaryButton } from '@/components/enforcement/ui';
import { TagChip } from '@/components/tags/TagChip';
import { TagPickerModal } from '@/components/tags/TagPickerModal';
import { FontFamily, Radius, Spacing } from '@/constants/theme';
import { useTheme } from '@/context/ThemeContext';
import { sameSet } from '@/hooks/useBusinessTagReview';
import { ReviewCategory } from '@/types/tags';
import { tagNameFor } from '@/utils/tags';

export function CategoryCard({
  category, selectedIds, savedIds, saving, disabled, error,
  onToggle, onAcceptAll, onReset, onSave,
}: {
  category: ReviewCategory;
  selectedIds: number[];
  /** What the server has right now. */
  savedIds: number[];
  saving: boolean;
  /** Another category is saving — hold buttons. */
  disabled: boolean;
  error: string | null;
  onToggle: (tagId: number) => void;
  onAcceptAll: () => void;
  onReset: () => void;
  onSave: () => void;
}) {
  const { colors } = useTheme();
  const [pickerOpen, setPickerOpen] = useState(false);
  const [confirmClear, setConfirmClear] = useState(false);

  const dirty = !sameSet(selectedIds, savedIds);
  const selected = new Set(selectedIds);
  const saved = new Set(savedIds);

  // Names for ids we only have as numbers (added via the picker, or sent bare).
  const nameOf = new Map<number, string>();
  [...category.current, ...category.suggested].forEach((t) => {
    if (t.id !== null) nameOf.set(t.id, t.name);
  });
  const label = (id: number) => nameOf.get(id) ?? tagNameFor(id);

  const removed = savedIds.filter((id) => !selected.has(id));
  const pendingSuggestions = category.suggested.filter((t) => t.id === null || !selected.has(t.id));
  const addable = pendingSuggestions.filter((t) => t.id !== null);
  const unsaveable = [...category.current, ...category.suggested].filter((t) => t.id === null);
  const added = selectedIds.filter((id) => !saved.has(id)).length;

  const willClear = selectedIds.length === 0 && savedIds.length > 0;
  const save = () => {
    if (willClear && !confirmClear) {
      setConfirmClear(true);
      return;
    }
    setConfirmClear(false);
    onSave();
  };

  return (
    <View
      style={[
        styles.card,
        { backgroundColor: colors.surfaceContainer, borderColor: dirty ? colors.primaryContainer : colors.borderSubtle },
      ]}
    >
      <View style={styles.head}>
        <Text style={[styles.title, { color: colors.onSurface }]} numberOfLines={2}>{category.name}</Text>
        {dirty && (
          <Text style={[styles.badge, { color: colors.primaryContainer, borderColor: colors.primaryContainer }]}>
            UNSAVED
          </Text>
        )}
      </View>
      <Text style={[styles.meta, { color: colors.onSurfaceVariant }]}>
        {category.id !== null ? `Category #${category.id}` : 'Category id not found in the response'}
        {' · '}{savedIds.length} tag{savedIds.length === 1 ? '' : 's'} saved
      </Text>

      <Text style={[styles.section, { color: colors.onSurfaceVariant }]}>TAGS</Text>
      <View style={styles.chips}>
        {selectedIds.map((id) => (
          <TagChip key={`s-${id}`} label={label(id)} tone={saved.has(id) ? 'kept' : 'added'} onPress={() => onToggle(id)} />
        ))}
        {removed.map((id) => (
          <TagChip key={`r-${id}`} label={label(id)} tone="removed" onPress={() => onToggle(id)} />
        ))}
        {selectedIds.length === 0 && removed.length === 0 && (
          <Text style={[styles.none, { color: colors.onSurfaceVariant }]}>No tags yet</Text>
        )}
      </View>

      {pendingSuggestions.length > 0 && (
        <>
          <Text style={[styles.section, { color: colors.onSurfaceVariant }]}>SUGGESTED</Text>
          <View style={styles.chips}>
            {pendingSuggestions.map((t, i) => (
              <TagChip
                key={`g-${t.id ?? `n${i}`}`}
                label={t.name}
                score={t.score}
                tone={t.id === null ? 'disabled' : 'suggested'}
                onPress={t.id === null ? undefined : () => onToggle(t.id as number)}
              />
            ))}
          </View>
        </>
      )}

      {unsaveable.length > 0 && (
        <Hint>
          {unsaveable.length} tag{unsaveable.length === 1 ? '' : 's'} came without an id and can&apos;t be saved from here.
        </Hint>
      )}
      {dirty && (
        <Hint>
          {added > 0 ? `+${added} added` : ''}{added > 0 && removed.length > 0 ? ' · ' : ''}
          {removed.length > 0 ? `−${removed.length} removed` : ''} — saving replaces this category&apos;s tags with the selection above.
        </Hint>
      )}

      {willClear && confirmClear && (
        <Text style={[styles.warn, { color: colors.error }]}>
          This removes every tag from &ldquo;{category.name}&rdquo;. Tap Remove all tags to confirm.
        </Text>
      )}
      <ErrorText message={error} />

      <View style={styles.actions}>
        <SecondaryButton label="Add tag" icon="add" onPress={() => setPickerOpen(true)} disabled={saving || disabled} />
        {addable.length > 1 && (
          <SecondaryButton label={`Accept all (${addable.length})`} icon="checkmark-done" onPress={onAcceptAll} disabled={saving || disabled} />
        )}
        {dirty && (
          <SecondaryButton
            label="Reset"
            onPress={() => { setConfirmClear(false); onReset(); }}
            disabled={saving || disabled}
          />
        )}
        {dirty && (
          <PrimaryButton
            label={willClear && confirmClear ? 'Remove all tags' : 'Save'}
            onPress={save}
            loading={saving}
            disabled={disabled || category.id === null}
            danger={willClear && confirmClear}
          />
        )}
      </View>

      {pickerOpen && (
        <TagPickerModal
          title={`Tags for ${category.name}`}
          selectedIds={selectedIds}
          onToggle={(tag) => onToggle(tag.id)}
          onClose={() => setPickerOpen(false)}
        />
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  card: { borderWidth: 1, borderRadius: Radius.lg, padding: Spacing.md, gap: Spacing.xs },
  head: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: Spacing.sm },
  title: { flex: 1, fontFamily: FontFamily.heading, fontSize: 16, fontWeight: '700' },
  badge: {
    fontFamily: FontFamily.mono, fontSize: 9, letterSpacing: 0.6, borderWidth: 1,
    borderRadius: Radius.full, paddingHorizontal: 7, paddingVertical: 2,
  },
  meta: { fontFamily: FontFamily.body, fontSize: 12 },
  section: { fontFamily: FontFamily.mono, fontSize: 10, letterSpacing: 0.6, marginTop: Spacing.xs },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  none: { fontFamily: FontFamily.body, fontSize: 12 },
  warn: { fontFamily: FontFamily.body, fontSize: 12, lineHeight: 16, fontWeight: '600' },
  actions: { flexDirection: 'row', flexWrap: 'wrap', gap: Spacing.xs, marginTop: Spacing.xs },
});
