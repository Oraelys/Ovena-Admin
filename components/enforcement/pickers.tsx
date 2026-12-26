/**
 * components/enforcement/pickers.tsx
 *
 * Form fields for choosing the people / businesses an enforcement action
 * targets. Each is a plain numeric text field (so an admin can paste an ID
 * they already have) plus a Browse button that opens a searchable list built
 * from data the app already loads:
 *
 *   <UserIdField>      one user   — useAdminUsers via components/notifications/UserPickerModal
 *   <UserIdsField>     many users — same picker, multi-select (identity bans)
 *   <BusinessIdField>  one business — useBusinesses (shared store)
 *
 * The pickers are rendered INSIDE the field, which sits inside the form
 * popup's content — a Modal opened from within another Modal's content is the
 * one nesting iOS handles reliably.
 *
 * Values are kept as the raw text the admin typed; the forms parse them on
 * submit (utils/enforcement → toPositiveInt / splitList).
 */

import { Ionicons } from '@expo/vector-icons';
import React, { useMemo, useState } from 'react';
import {
  FlatList,
  Modal,
  Platform,
  Pressable,
  StatusBar,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { FieldLabel, Hint } from '@/components/enforcement/ui';
import { Skeleton } from '@/components/Skeleton';
import { UserPickerModal } from '@/components/notifications/UserPickerModal';
import { FontFamily, Radius, Spacing } from '@/constants/theme';
import { useTheme } from '@/context/ThemeContext';
import { useBusinesses } from '@/hooks/useBusinesses';
import { ManagedBusiness } from '@/types/businessManagement';
import { splitList, toPositiveInt } from '@/utils/enforcement';

function BrowseButton({ onPress }: { onPress: () => void }) {
  const { colors } = useTheme();
  return (
    <Pressable
      onPress={onPress}
      style={[styles.browse, { borderColor: colors.borderSubtle, backgroundColor: colors.surface }]}
    >
      <Ionicons name="search-outline" size={16} color={colors.onSurface} />
      <Text style={[styles.browseText, { color: colors.onSurface }]}>Browse</Text>
    </Pressable>
  );
}

// ── one user ────────────────────────────────────────────────────────────────

export function UserIdField({
  label = 'User', value, onChange, onPick,
}: {
  label?: string;
  value: string;
  onChange: (v: string) => void;
  /** Called after a user is chosen from Browse (not on typing). */
  onPick?: (id: string) => void;
}) {
  const { colors } = useTheme();
  const [open, setOpen] = useState(false);
  const selected = toPositiveInt(value);

  return (
    <View style={{ gap: 4 }}>
      <FieldLabel>{label}</FieldLabel>
      <View style={styles.inputRow}>
        <TextInput
          style={[styles.input, { color: colors.onSurface, backgroundColor: colors.surface, borderColor: colors.borderSubtle }]}
          placeholder="User ID"
          placeholderTextColor={colors.onSurfaceVariant + '80'}
          value={value}
          onChangeText={(t) => onChange(t.replace(/[^0-9]/g, ''))}
          keyboardType="number-pad"
        />
        <BrowseButton onPress={() => setOpen(true)} />
      </View>
      {open && (
        <UserPickerModal
          selectedIds={selected ? [selected] : []}
          onToggle={(id) => {
            onChange(String(id));
            onPick?.(String(id));
            setOpen(false);
          }}
          onClose={() => setOpen(false)}
        />
      )}
    </View>
  );
}

// ── many users ──────────────────────────────────────────────────────────────

export function UserIdsField({
  label = 'User IDs', value, onChange,
}: {
  label?: string;
  value: string;
  onChange: (v: string) => void;
}) {
  const { colors } = useTheme();
  const [open, setOpen] = useState(false);
  const ids = useMemo(
    () => splitList(value).map((v) => Number(v)).filter((n) => Number.isInteger(n) && n > 0),
    [value],
  );

  const toggle = (id: number) => {
    const next = ids.includes(id) ? ids.filter((x) => x !== id) : [...ids, id];
    onChange(next.join(', '));
  };

  return (
    <View style={{ gap: 4 }}>
      <FieldLabel>{label}</FieldLabel>
      <View style={styles.inputRow}>
        <TextInput
          style={[
            styles.input,
            { color: colors.onSurface, backgroundColor: colors.surface, borderColor: colors.borderSubtle },
          ]}
          placeholder="e.g. 12, 48, 97"
          placeholderTextColor={colors.onSurfaceVariant + '80'}
          value={value}
          onChangeText={onChange}
          autoCapitalize="none"
          autoCorrect={false}
        />
        <BrowseButton onPress={() => setOpen(true)} />
      </View>
      <Hint>Comma separated. Every account listed here is banned.</Hint>
      {open && (
        <UserPickerModal selectedIds={ids} onToggle={toggle} onClose={() => setOpen(false)} />
      )}
    </View>
  );
}

// ── one business ────────────────────────────────────────────────────────────

function BusinessPickerModal({
  selectedId, onSelect, onClose,
}: {
  selectedId: number | null;
  onSelect: (b: ManagedBusiness) => void;
  onClose: () => void;
}) {
  const { colors } = useTheme();
  const insets = useSafeAreaInsets();
  const { businesses, loading, error } = useBusinesses();
  const [query, setQuery] = useState('');

  // Android modals draw edge-to-edge — keep the header clear of the status bar.
  const topPad = Platform.OS === 'android' ? Math.max(insets.top, StatusBar.currentHeight ?? 0) : 0;

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return businesses;
    return businesses.filter(
      (b) =>
        String(b.id).includes(q) ||
        (b.business_name ?? '').toLowerCase().includes(q) ||
        (b.email ?? '').toLowerCase().includes(q) ||
        (b.phone_number ?? '').toLowerCase().includes(q),
    );
  }, [businesses, query]);

  return (
    <Modal
      visible
      animationType="slide"
      presentationStyle="pageSheet"
      statusBarTranslucent
      onRequestClose={onClose}
    >
      <View style={[styles.sheet, { backgroundColor: colors.background, paddingTop: topPad }]}>
        <View style={[styles.sheetHeader, { borderBottomColor: colors.borderSubtle }]}>
          <Text style={[styles.sheetTitle, { color: colors.onSurface }]}>Pick a business</Text>
          <Pressable onPress={onClose} style={[styles.doneBtn, { backgroundColor: colors.primaryContainer }]}>
            <Text style={[styles.doneText, { color: colors.onPrimaryContainer }]}>Close</Text>
          </Pressable>
        </View>

        <View style={[styles.searchWrap, { backgroundColor: colors.surfaceContainer, borderColor: colors.borderSubtle }]}>
          <Ionicons name="search-outline" size={18} color={colors.onSurfaceVariant} />
          <TextInput
            style={[styles.searchInput, { color: colors.onSurface }]}
            placeholder="Search by name, ID, email or phone..."
            placeholderTextColor={colors.onSurfaceVariant + '80'}
            value={query}
            onChangeText={setQuery}
            autoCapitalize="none"
          />
        </View>

        {!!error && <Text style={[styles.error, { color: colors.error }]}>{error}</Text>}

        {loading && businesses.length === 0 ? (
          <View style={{ paddingHorizontal: Spacing.gutter, gap: Spacing.xs }}>
            {Array.from({ length: 7 }).map((_, i) => (
              <View
                key={i}
                style={[styles.bizRow, { backgroundColor: colors.surfaceContainer, borderColor: colors.borderSubtle }]}
              >
                <View style={{ flex: 1, gap: 6 }}>
                  <Skeleton width={i % 2 === 0 ? '58%' : '44%'} height={14} />
                  <Skeleton width={i % 2 === 0 ? '36%' : '50%'} height={11} />
                </View>
              </View>
            ))}
          </View>
        ) : (
          <FlatList
            data={filtered}
            keyExtractor={(b) => String(b.id)}
            contentContainerStyle={{ paddingHorizontal: Spacing.gutter, paddingBottom: insets.bottom + Spacing.xl }}
            ItemSeparatorComponent={() => <View style={{ height: Spacing.xs }} />}
            keyboardShouldPersistTaps="handled"
            ListEmptyComponent={
              <Text style={[styles.empty, { color: colors.onSurfaceVariant }]}>No businesses match.</Text>
            }
            renderItem={({ item }) => {
              const selected = item.id === selectedId;
              return (
                <Pressable
                  onPress={() => onSelect(item)}
                  style={({ pressed }) => [
                    styles.bizRow,
                    {
                      backgroundColor: selected ? colors.primaryContainer + '1A' : colors.surfaceContainer,
                      borderColor: selected ? colors.primaryContainer : colors.borderSubtle,
                      opacity: pressed ? 0.85 : 1,
                    },
                  ]}
                >
                  <View style={{ flex: 1, gap: 2 }}>
                    <Text style={[styles.bizName, { color: colors.onSurface }]} numberOfLines={1}>
                      {item.business_name}
                    </Text>
                    <Text style={[styles.bizMeta, { color: colors.onSurfaceVariant }]} numberOfLines={1}>
                      #{item.id} · {item.business_address || item.email || 'No address'}
                    </Text>
                  </View>
                  {selected && <Ionicons name="checkmark-circle" size={20} color={colors.primaryContainer} />}
                </Pressable>
              );
            }}
          />
        )}
      </View>
    </Modal>
  );
}

export function BusinessIdField({
  label = 'Business', value, onChange, hint, onPick,
}: {
  label?: string;
  value: string;
  onChange: (v: string) => void;
  hint?: string;
  /** Called after a business is chosen from Browse (not on typing). */
  onPick?: (id: string) => void;
}) {
  const { colors } = useTheme();
  const [open, setOpen] = useState(false);
  const [pickedName, setPickedName] = useState<string | null>(null);
  const selected = toPositiveInt(value);

  return (
    <View style={{ gap: 4 }}>
      <FieldLabel>{label}</FieldLabel>
      <View style={styles.inputRow}>
        <TextInput
          style={[styles.input, { color: colors.onSurface, backgroundColor: colors.surface, borderColor: colors.borderSubtle }]}
          placeholder="Business ID"
          placeholderTextColor={colors.onSurfaceVariant + '80'}
          value={value}
          onChangeText={(t) => {
            setPickedName(null);
            onChange(t.replace(/[^0-9]/g, ''));
          }}
          keyboardType="number-pad"
        />
        <BrowseButton onPress={() => setOpen(true)} />
      </View>
      {!!pickedName && <Hint>{pickedName}</Hint>}
      {!!hint && !pickedName && <Hint>{hint}</Hint>}
      {open && (
        <BusinessPickerModal
          selectedId={selected}
          onSelect={(b) => {
            onChange(String(b.id));
            onPick?.(String(b.id));
            setPickedName(b.business_name);
            setOpen(false);
          }}
          onClose={() => setOpen(false)}
        />
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  inputRow: { flexDirection: 'row', gap: Spacing.xs, alignItems: 'center' },
  input: {
    flex: 1, fontFamily: FontFamily.body, fontSize: 14, borderWidth: 1, borderRadius: Radius.md,
    paddingHorizontal: Spacing.sm, paddingVertical: Spacing.sm,
  },
  browse: {
    flexDirection: 'row', alignItems: 'center', gap: 6, borderWidth: 1,
    borderRadius: Radius.md, paddingHorizontal: Spacing.sm, paddingVertical: Spacing.sm + 1,
  },
  browseText: { fontFamily: FontFamily.body, fontSize: 13, fontWeight: '600' },

  sheet: { flex: 1 },
  sheetHeader: {
    flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between',
    paddingHorizontal: Spacing.gutter, paddingVertical: Spacing.md, borderBottomWidth: StyleSheet.hairlineWidth,
  },
  sheetTitle: { fontFamily: FontFamily.heading, fontSize: 18, fontWeight: '700' },
  doneBtn: { borderRadius: Radius.full, paddingHorizontal: Spacing.md, paddingVertical: 8 },
  doneText: { fontFamily: FontFamily.body, fontSize: 13, fontWeight: '700' },
  searchWrap: {
    flexDirection: 'row', alignItems: 'center', gap: Spacing.xs, borderWidth: 1, borderRadius: Radius.full,
    paddingHorizontal: Spacing.md, height: 44, margin: Spacing.gutter,
  },
  searchInput: { flex: 1, fontFamily: FontFamily.body, fontSize: 13, height: '100%' },
  error: { fontFamily: FontFamily.body, fontSize: 12, paddingHorizontal: Spacing.gutter },
  empty: { fontFamily: FontFamily.body, fontSize: 13, textAlign: 'center', marginTop: Spacing.lg },
  bizRow: {
    flexDirection: 'row', alignItems: 'center', gap: Spacing.sm, borderWidth: 1,
    borderRadius: Radius.lg, padding: Spacing.sm,
  },
  bizName: { fontFamily: FontFamily.heading, fontSize: 14, fontWeight: '700' },
  bizMeta: { fontFamily: FontFamily.body, fontSize: 12 },
});
