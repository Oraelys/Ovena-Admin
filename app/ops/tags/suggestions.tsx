/**
 * app/ops/tags/suggestions.tsx
 *
 * New tag suggestions — the platform-wide gap finder.
 *   GET …/new-tag-suggestions/?threshold&min_usage&cluster_threshold
 * Category names in real use that match no GlobalTag yet, clustered and
 * ranked by usage. Tap one to see everything the server said about it and
 * create a tag from it ("Create tag" opens the tag form with the name
 * filled in — editable — and refreshes the list afterwards).
 *
 * "Tune" changes the three server parameters:
 *   threshold          how close a name must be to an existing tag to count as covered
 *   min_usage          fewest categories using a name before it's suggested
 *   cluster_threshold  how similar two names must be to be grouped together
 *
 * ⚠️ The response shape isn't confirmed: the body is logged in full
 * (💡 in Metro) and read leniently (utils/tags.ts → parseNewSuggestions).
 * "Raw" shows the response exactly as sent.
 */

import React, { useCallback, useMemo, useState } from 'react';
import { FlatList, RefreshControl, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import {
  ErrorText,
  FormModal,
  Hint,
  ListState,
  PrimaryButton,
  RecordRow,
  RecordSheet,
  ScreenHeader,
  SecondaryButton,
  TextField,
} from '@/components/enforcement/ui';
import ScreenWrapper from '@/components/ScreenWrapper';
import { Toast } from '@/components/support/Toast';
import { RawJsonModal } from '@/components/tags/RawJsonModal';
import { RowSkeletons } from '@/components/tags/Skeletons';
import { TagFormModal } from '@/components/tags/TagFormModals';
import { FontFamily, Spacing } from '@/constants/theme';
import { useTheme } from '@/context/ThemeContext';
import { useNewTagSuggestions } from '@/hooks/useNewTagSuggestions';
import { useToast } from '@/hooks/useToast';
import { DEFAULT_SUGGESTION_PARAMS, NewTagSuggestion, NewTagSuggestionParams } from '@/types/tags';

const num = (text: string) => Number(text.trim().replace(',', '.'));

export default function NewTagSuggestionsScreen() {
  const { colors } = useTheme();
  const insets = useSafeAreaInsets();
  const { show, toastProps } = useToast();

  const [params, setParams] = useState<NewTagSuggestionParams>(DEFAULT_SUGGESTION_PARAMS);
  const { raw, suggestions, loading, error, refresh } = useNewTagSuggestions(params);

  const [selectedKey, setSelectedKey] = useState<string | null>(null);
  const [createName, setCreateName] = useState<string | null>(null);
  const [tagFormOpen, setTagFormOpen] = useState(false);
  const [rawOpen, setRawOpen] = useState(false);

  // Tune form
  const [tuneOpen, setTuneOpen] = useState(false);
  const [draft, setDraft] = useState({ threshold: '', min_usage: '', cluster_threshold: '' });
  const [tuneError, setTuneError] = useState<string | null>(null);

  const selected = useMemo(() => suggestions.find((s) => s.key === selectedKey) ?? null, [suggestions, selectedKey]);
  const closeSheet = useCallback(() => setSelectedKey(null), []);

  const openTune = () => {
    setDraft({
      threshold: String(params.threshold),
      min_usage: String(params.min_usage),
      cluster_threshold: String(params.cluster_threshold),
    });
    setTuneError(null);
    setTuneOpen(true);
  };

  const applyTune = () => {
    const threshold = num(draft.threshold);
    const cluster = num(draft.cluster_threshold);
    const minUsage = num(draft.min_usage);
    if (!(threshold >= 0 && threshold <= 1)) return setTuneError('Threshold must be between 0 and 1.');
    if (!(cluster >= 0 && cluster <= 1)) return setTuneError('Cluster threshold must be between 0 and 1.');
    if (!Number.isInteger(minUsage) || minUsage < 1) return setTuneError('Minimum usage must be a whole number, 1 or more.');
    setTuneOpen(false);
    setParams({ threshold, min_usage: minUsage, cluster_threshold: cluster });
  };

  const startCreate = (s: NewTagSuggestion) => {
    closeSheet();
    // Let the sheet finish dismissing — iOS can't present a second modal mid-dismiss.
    setTimeout(() => {
      setCreateName(s.title);
      setTagFormOpen(true);
    }, 350);
  };

  const subtitleOf = (s: NewTagSuggestion) =>
    s.members.length > 0 ? `Also: ${s.members.slice(0, 4).join(', ')}${s.members.length > 4 ? '…' : ''}` : undefined;

  const showSkeleton = loading && suggestions.length === 0;
  const nothingFound = !loading && !error && raw !== null && suggestions.length === 0;

  return (
    <ScreenWrapper>
      <ScreenHeader
        title="New tag suggestions"
        subtitle={loading && suggestions.length === 0 ? 'Looking for gaps…' : `${suggestions.length} found`}
        actionLabel="Tune"
        actionIcon="options-outline"
        onAction={openTune}
      />

      <FlatList
        style={{ flex: 1 }}
        data={showSkeleton ? [] : suggestions}
        keyExtractor={(s) => s.key}
        contentContainerStyle={[styles.listContent, { paddingBottom: insets.bottom + Spacing.xl }]}
        ItemSeparatorComponent={() => <View style={{ height: Spacing.sm }} />}
        refreshControl={<RefreshControl refreshing={false} onRefresh={refresh} />}
        ListHeaderComponent={
          showSkeleton ? (
            <RowSkeletons count={6} />
          ) : (
            <>
              <ListState loading={false} error={error} empty={false} emptyText="" onRetry={refresh} />
              {nothingFound && (
                <View style={styles.emptyWrap}>
                  <Text style={[styles.empty, { color: colors.onSurfaceVariant }]}>
                    No gaps found with these settings — or the response layout wasn&apos;t recognised.
                  </Text>
                  <View style={styles.emptyButtons}>
                    <SecondaryButton label="Tune" icon="options-outline" onPress={openTune} />
                    <SecondaryButton label="View raw" icon="code-slash-outline" onPress={() => setRawOpen(true)} />
                  </View>
                </View>
              )}
              {suggestions.length > 0 && (
                <Text style={[styles.params, { color: colors.onSurfaceVariant }]}>
                  threshold {params.threshold} · min usage {params.min_usage} · cluster {params.cluster_threshold}
                </Text>
              )}
            </>
          )
        }
        ListFooterComponent={
          raw !== null && suggestions.length > 0 ? (
            <View style={styles.rawLink}>
              <SecondaryButton label="View raw response" icon="code-slash-outline" onPress={() => setRawOpen(true)} />
            </View>
          ) : null
        }
        renderItem={({ item }) => (
          <RecordRow
            edge={colors.primaryContainer}
            title={item.title}
            subtitle={subtitleOf(item)}
            pills={[
              ...(item.usage !== null ? [{ label: `Used ${item.usage}×`, color: colors.primaryContainer }] : []),
              ...(item.members.length > 0
                ? [{ label: `${item.members.length} similar`, color: colors.onSurfaceVariant }]
                : []),
            ]}
            onPress={() => setSelectedKey(item.key)}
          />
        )}
      />

      <RecordSheet
        visible={selected !== null}
        title={selected?.title ?? ''}
        subtitle={selected?.usage !== null && selected ? `Used by ${selected.usage} categories` : undefined}
        record={selected ? selected.raw : null}
        onClose={closeSheet}
        actions={
          selected ? (
            <SecondaryButton label="Create tag" icon="add-circle-outline" onPress={() => startCreate(selected)} flex />
          ) : undefined
        }
      />

      <TagFormModal
        visible={tagFormOpen}
        initialName={createName ?? ''}
        onClose={() => setTagFormOpen(false)}
        onSaved={(tag) => {
          setTagFormOpen(false);
          show(`Tag "${tag.name}" ready`);
          refresh(); // the gap it closes should drop off the list
        }}
      />

      <FormModal
        visible={tuneOpen}
        title="Tune suggestions"
        subtitle="Sent to the server with the request."
        onClose={() => setTuneOpen(false)}
        footer={
          <>
            <SecondaryButton label="Cancel" onPress={() => setTuneOpen(false)} />
            <SecondaryButton
              label="Defaults"
              onPress={() =>
                setDraft({
                  threshold: String(DEFAULT_SUGGESTION_PARAMS.threshold),
                  min_usage: String(DEFAULT_SUGGESTION_PARAMS.min_usage),
                  cluster_threshold: String(DEFAULT_SUGGESTION_PARAMS.cluster_threshold),
                })
              }
            />
            <PrimaryButton label="Apply" onPress={applyTune} />
          </>
        }
      >
        <TextField
          label="Threshold (0–1)"
          value={draft.threshold}
          onChangeText={(t) => setDraft((d) => ({ ...d, threshold: t }))}
          hint="How close a category name must be to an existing tag to count as already covered."
        />
        <TextField
          label="Minimum usage"
          value={draft.min_usage}
          onChangeText={(t) => setDraft((d) => ({ ...d, min_usage: t.replace(/[^0-9]/g, '') }))}
          keyboardType="number-pad"
          hint="Fewest categories using a name before it is suggested."
        />
        <TextField
          label="Cluster threshold (0–1)"
          value={draft.cluster_threshold}
          onChangeText={(t) => setDraft((d) => ({ ...d, cluster_threshold: t }))}
          hint="How similar two names must be to be grouped into one suggestion."
        />
        <Hint>Defaults: 0.5 · 2 · 0.75</Hint>
        <ErrorText message={tuneError} />
      </FormModal>

      <RawJsonModal
        visible={rawOpen}
        title="New tag suggestions — raw response"
        data={raw}
        onClose={() => setRawOpen(false)}
      />
      <Toast {...toastProps} />
    </ScreenWrapper>
  );
}

const styles = StyleSheet.create({
  listContent: { paddingHorizontal: Spacing.gutter, paddingTop: Spacing.md, flexGrow: 1, gap: 0 },
  params: { fontFamily: FontFamily.mono, fontSize: 10, letterSpacing: 0.3, marginBottom: Spacing.sm },
  emptyWrap: { gap: Spacing.sm, alignItems: 'center', marginTop: Spacing.lg },
  empty: { fontFamily: FontFamily.body, fontSize: 13, textAlign: 'center' },
  emptyButtons: { flexDirection: 'row', gap: Spacing.sm },
  rawLink: { marginTop: Spacing.md, alignItems: 'center' },
});
