/**
 * components/tags/TagFormModals.tsx
 *
 * The two create / edit forms for the tag library:
 *
 *   <TagFormModal>    a GlobalTag — name + optional group.
 *       create: POST …/global-tags/ (idempotent case-insensitively: a name
 *               that already exists comes back as the existing tag).
 *       edit:   PATCH …/global-tags/{id}/ with only what changed.
 *       `initialName` pre-fills the name (used by "create tag" on a new-tag
 *       suggestion).
 *
 *   <GroupFormModal>  a TagGroup — name, image URL, member tags, and
 *       "move tags from other groups". create: POST …/tag-groups/ · edit: PUT
 *       …/tag-groups/{id}/ (the tag list is replaced with the one shown).
 *       A group only carries tag IDS, so member names come from the shared
 *       name cache (utils/tags) which is filled up front when editing.
 *
 * Each form calls the API itself and reports success via `onSaved`; errors
 * (including the backend's field errors) are shown inline.
 */

import React, { useEffect, useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';

import {
  ErrorText,
  FieldLabel,
  FormModal,
  Hint,
  PickerField,
  PrimaryButton,
  SecondaryButton,
  SwitchRow,
  TextField,
} from '@/components/enforcement/ui';
import { GroupPickerModal } from '@/components/tags/GroupPickerModal';
import { TagPickerModal } from '@/components/tags/TagPickerModal';
import { FontFamily, Radius, Spacing } from '@/constants/theme';
import { useAuth } from '@/context/AuthContext';
import { useTheme } from '@/context/ThemeContext';
import { useEnforcementAction } from '@/hooks/useEnforcementAction';
import {
  createGlobalTag,
  createTagGroup,
  primeTagNames,
  replaceTagGroup,
  updateGlobalTag,
} from '@/services/tagsApi';
import { GlobalTag, TagGroup } from '@/types/tags';
import { rememberTag, tagNameFor } from '@/utils/tags';

// ════════════════════════════════════════════════════════════════════════════
// Tag
// ════════════════════════════════════════════════════════════════════════════

export function TagFormModal({
  visible, tag, initialName, onClose, onSaved,
}: {
  visible: boolean;
  /** Editing this tag; omit / null to create. */
  tag?: GlobalTag | null;
  initialName?: string;
  onClose: () => void;
  onSaved: (tag: GlobalTag, created: boolean) => void;
}) {
  const { busy, error, run, clearError } = useEnforcementAction();
  const [formError, setFormError] = useState<string | null>(null);
  const [name, setName] = useState('');
  const [groupId, setGroupId] = useState<number | null>(null);
  const [groupName, setGroupName] = useState<string | null>(null);
  const [pickerOpen, setPickerOpen] = useState(false);

  useEffect(() => {
    if (!visible) return;
    setName(tag?.name ?? initialName ?? '');
    setGroupId(tag?.group ?? null);
    setGroupName(tag?.group_name ?? null);
    setPickerOpen(false);
    setFormError(null);
    clearError();
  }, [visible]);

  const submit = async () => {
    setFormError(null);
    const trimmed = name.trim();
    if (!trimmed) return setFormError('A tag needs a name.');

    if (tag) {
      const changes: { name?: string; group?: number | null } = {};
      if (trimmed !== tag.name) changes.name = trimmed;
      if (groupId !== tag.group) changes.group = groupId;
      if (Object.keys(changes).length === 0) return setFormError('Nothing has changed.');
      const res = await run((t) => updateGlobalTag(tag.id, changes, t), 'Could not update the tag.');
      if (res) onSaved(res, false);
      return;
    }

    const res = await run((t) => createGlobalTag({ name: trimmed, group: groupId }, t), 'Could not create the tag.');
    if (res) onSaved(res, true);
  };

  return (
    <FormModal
      visible={visible}
      title={tag ? 'Edit tag' : 'New tag'}
      subtitle={tag ? `Tag #${tag.id}` : 'Creating a name that already exists returns the existing tag.'}
      busy={busy}
      onClose={onClose}
      footer={
        <>
          <SecondaryButton label="Cancel" onPress={onClose} disabled={busy} />
          <PrimaryButton label={tag ? 'Save' : 'Create tag'} onPress={submit} loading={busy} />
        </>
      }
    >
      <TextField
        label="Name"
        value={name}
        onChangeText={setName}
        placeholder="e.g. Vegan"
        autoCapitalize="sentences"
        editable={!busy}
      />
      <PickerField
        label="Group (optional)"
        valueText={groupId !== null ? (groupName ?? `Group #${groupId}`) : ''}
        placeholder="No group"
        onPress={() => setPickerOpen(true)}
        onClear={() => { setGroupId(null); setGroupName(null); }}
      />
      <ErrorText message={formError ?? error} />
      {pickerOpen && (
        <GroupPickerModal
          selectedId={groupId}
          onSelect={(g) => {
            setGroupId(g ? g.id : null);
            setGroupName(g ? g.name : null);
            setPickerOpen(false);
          }}
          onClose={() => setPickerOpen(false)}
        />
      )}
    </FormModal>
  );
}

// ════════════════════════════════════════════════════════════════════════════
// Group
// ════════════════════════════════════════════════════════════════════════════

const MAX_CHIPS = 30;

export function GroupFormModal({
  visible, group, onClose, onSaved,
}: {
  visible: boolean;
  /** Editing this group; omit / null to create. */
  group?: TagGroup | null;
  onClose: () => void;
  onSaved: (group: TagGroup, created: boolean) => void;
}) {
  const { colors } = useTheme();
  const { tokens } = useAuth();
  const { busy, error, run, clearError } = useEnforcementAction();
  const [formError, setFormError] = useState<string | null>(null);

  const [name, setName] = useState('');
  const [images, setImages] = useState('');
  const [tagIds, setTagIds] = useState<number[]>([]);
  const [allowReassign, setAllowReassign] = useState(false);
  const [pickerOpen, setPickerOpen] = useState(false);
  const [, setNamesLoaded] = useState(0); // re-render once tag names are cached

  useEffect(() => {
    if (!visible) return;
    setName(group?.name ?? '');
    setImages(group?.images ?? '');
    setTagIds(group?.tags ?? []);
    setAllowReassign(false);
    setPickerOpen(false);
    setFormError(null);
    clearError();
    if (group && tokens?.accessToken) {
      primeTagNames(tokens.accessToken).then(() => setNamesLoaded((n) => n + 1));
    }
  }, [visible]);

  const toggleTag = (tag: GlobalTag) => {
    rememberTag(tag);
    setTagIds((prev) => (prev.includes(tag.id) ? prev.filter((x) => x !== tag.id) : [...prev, tag.id]));
  };

  const submit = async () => {
    setFormError(null);
    if (!name.trim()) return setFormError('A group needs a name.');
    const input = { name, images, tags: tagIds, allow_reassign: allowReassign };
    const res = group
      ? await run((t) => replaceTagGroup(group.id, input, t), 'Could not update the group.')
      : await run((t) => createTagGroup(input, t), 'Could not create the group.');
    if (res) onSaved(res, !group);
  };

  return (
    <FormModal
      visible={visible}
      title={group ? 'Edit tag group' : 'New tag group'}
      subtitle={group ? `Group #${group.id}` : undefined}
      busy={busy}
      onClose={onClose}
      footer={
        <>
          <SecondaryButton label="Cancel" onPress={onClose} disabled={busy} />
          <PrimaryButton label={group ? 'Save' : 'Create group'} onPress={submit} loading={busy} />
        </>
      }
    >
      <TextField label="Name" value={name} onChangeText={setName} placeholder="e.g. Dietary" autoCapitalize="sentences" editable={!busy} />
      <TextField
        label="Image URL (optional)"
        value={images}
        onChangeText={setImages}
        placeholder="https://…"
        editable={!busy}
      />

      <View style={{ gap: 6 }}>
        <FieldLabel>Tags in this group ({tagIds.length})</FieldLabel>
        <View style={styles.chips}>
          {tagIds.slice(0, MAX_CHIPS).map((id) => (
            <Pressable
              key={id}
              onPress={() => setTagIds((prev) => prev.filter((x) => x !== id))}
              style={[styles.chip, { backgroundColor: colors.surface, borderColor: colors.borderSubtle }]}
            >
              <Text style={[styles.chipText, { color: colors.onSurface }]} numberOfLines={1}>{tagNameFor(id)}</Text>
              <Ionicons name="close" size={13} color={colors.onSurfaceVariant} />
            </Pressable>
          ))}
          {tagIds.length > MAX_CHIPS && (
            <Text style={[styles.more, { color: colors.onSurfaceVariant }]}>+{tagIds.length - MAX_CHIPS} more</Text>
          )}
          {tagIds.length === 0 && <Text style={[styles.more, { color: colors.onSurfaceVariant }]}>No tags selected</Text>}
        </View>
        <View style={{ flexDirection: 'row' }}>
          <SecondaryButton label="Choose tags" icon="pricetags-outline" onPress={() => setPickerOpen(true)} disabled={busy} />
        </View>
        {!!group && <Hint>Saving replaces the group&apos;s tags with the list above.</Hint>}
      </View>

      <SwitchRow
        label="Move tags from other groups"
        hint="A tag can only be in one group. If a chosen tag is already in another group, move it here instead of rejecting the save."
        value={allowReassign}
        onChange={setAllowReassign}
        disabled={busy}
      />
      <ErrorText message={formError ?? error} />

      {pickerOpen && (
        <TagPickerModal
          title={name.trim() ? `Tags for ${name.trim()}` : 'Choose tags'}
          selectedIds={tagIds}
          onToggle={toggleTag}
          onClose={() => setPickerOpen(false)}
        />
      )}
    </FormModal>
  );
}

const styles = StyleSheet.create({
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: 6, alignItems: 'center' },
  chip: {
    flexDirection: 'row', alignItems: 'center', gap: 5, borderWidth: 1,
    borderRadius: Radius.full, paddingVertical: 5, paddingHorizontal: 10, maxWidth: '100%',
  },
  chipText: { fontFamily: FontFamily.body, fontSize: 12, fontWeight: '600', flexShrink: 1 },
  more: { fontFamily: FontFamily.body, fontSize: 12, paddingVertical: Spacing.xs },
});
