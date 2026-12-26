/**
 * components/tags/RawJsonModal.tsx
 *
 * Shows a response exactly as the server sent it. The business tag-suggestions
 * and new-tag-suggestions payloads are not documented yet, so when the
 * screens can't recognise their layout (or the admin just wants to check),
 * this is the fallback — the same body is also logged in full to the console.
 */

import React from 'react';
import { StyleSheet, Text } from 'react-native';

import { FormModal, SecondaryButton } from '@/components/enforcement/ui';
import { FontFamily } from '@/constants/theme';
import { useTheme } from '@/context/ThemeContext';

const MAX_CHARS = 20_000;

export function RawJsonModal({
  visible, title, data, onClose,
}: {
  visible: boolean;
  title: string;
  data: unknown;
  onClose: () => void;
}) {
  const { colors } = useTheme();
  let text = '';
  try {
    text = JSON.stringify(data, null, 2) ?? '';
  } catch {
    text = String(data);
  }
  const truncated = text.length > MAX_CHARS;

  return (
    <FormModal
      visible={visible}
      title={title}
      subtitle="Exactly what the server returned."
      onClose={onClose}
      footer={<SecondaryButton label="Close" onPress={onClose} />}
    >
      <Text style={[styles.json, { color: colors.onSurface }]} selectable>
        {truncated ? `${text.slice(0, MAX_CHARS)}\n… (truncated — see the console for the full body)` : text}
      </Text>
    </FormModal>
  );
}

const styles = StyleSheet.create({
  json: { fontFamily: FontFamily.mono, fontSize: 11, lineHeight: 16 },
});
