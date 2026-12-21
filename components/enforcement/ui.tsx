/**
 * components/enforcement/ui.tsx
 *
 * Small shared pieces for the enforcement section (penalties, suspensions,
 * identity bans, appeals), so the four screens and their popups look and
 * behave the same: screen header, filter chips, search box, list rows,
 * centred form popup, confirm popup, key/value record sheet, and the form
 * fields the popups use. Styling follows the existing driver / user-action
 * screens (same tokens, same pill + left-edge row language).
 */

import { Ionicons } from '@expo/vector-icons';
import { router } from 'expo-router';
import React from 'react';
import {
  ActivityIndicator,
  KeyboardAvoidingView,
  Modal,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Switch,
  Text,
  TextInput,
  View,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { FontFamily, Radius, Spacing } from '@/constants/theme';
import { useTheme } from '@/context/ThemeContext';
import { displayValue } from '@/utils/enforcement';
import { humanize } from '@/utils/drivers';
import { withAlpha } from '@/utils/format';

export type Colors = ReturnType<typeof useTheme>['colors'];
type IconName = keyof typeof Ionicons.glyphMap;

// ════════════════════════════════════════════════════════════════════════════
// Buttons
// ════════════════════════════════════════════════════════════════════════════

export function PrimaryButton({
  label, onPress, loading, disabled, danger, flex,
}: {
  label: string;
  onPress: () => void;
  loading?: boolean;
  disabled?: boolean;
  danger?: boolean;
  flex?: boolean;
}) {
  const { colors } = useTheme();
  const bg = danger ? colors.error : colors.primaryContainer;
  const fg = danger ? '#FFFFFF' : colors.onPrimaryContainer;
  return (
    <Pressable
      onPress={onPress}
      disabled={loading || disabled}
      style={[
        styles.primaryBtn,
        flex && { flex: 1 },
        { backgroundColor: bg, opacity: loading ? 0.7 : disabled ? 0.4 : 1 },
      ]}
    >
      {loading ? (
        <ActivityIndicator size="small" color={fg} />
      ) : (
        <Text style={[styles.primaryBtnText, { color: fg }]}>{label}</Text>
      )}
    </Pressable>
  );
}

export function SecondaryButton({
  label, icon, onPress, disabled, flex,
}: {
  label: string;
  icon?: IconName;
  onPress: () => void;
  disabled?: boolean;
  flex?: boolean;
}) {
  const { colors } = useTheme();
  return (
    <Pressable
      onPress={onPress}
      disabled={disabled}
      style={[
        styles.secondaryBtn,
        flex && { flex: 1, justifyContent: 'center' },
        { borderColor: colors.borderSubtle, opacity: disabled ? 0.5 : 1 },
      ]}
    >
      {!!icon && <Ionicons name={icon} size={16} color={colors.onSurface} />}
      <Text style={[styles.secondaryBtnText, { color: colors.onSurface }]}>{label}</Text>
    </Pressable>
  );
}

// ════════════════════════════════════════════════════════════════════════════
// Screen scaffolding
// ════════════════════════════════════════════════════════════════════════════

/** Top bar with a back arrow, title and an optional action button. */
export function ScreenHeader({
  title, subtitle, actionLabel, actionIcon = 'add', onAction,
}: {
  title: string;
  subtitle?: string;
  actionLabel?: string;
  actionIcon?: IconName;
  onAction?: () => void;
}) {
  const { colors } = useTheme();
  return (
    <View style={[styles.header, { borderBottomColor: colors.border }]}>
      <Pressable onPress={() => router.back()} hitSlop={10} style={styles.backBtn}>
        <Ionicons name="chevron-back" size={22} color={colors.onSurface} />
      </Pressable>
      <View style={styles.headerText}>
        <Text style={[styles.headerTitle, { color: colors.onSurface }]} numberOfLines={1}>{title}</Text>
        {!!subtitle && (
          <Text style={[styles.headerSub, { color: colors.onSurfaceVariant }]} numberOfLines={1}>{subtitle}</Text>
        )}
      </View>
      {!!onAction && (
        <Pressable
          onPress={onAction}
          style={[styles.headerAction, { backgroundColor: colors.primaryContainer }]}
        >
          <Ionicons name={actionIcon} size={16} color={colors.onPrimaryContainer} />
          {!!actionLabel && (
            <Text style={[styles.headerActionText, { color: colors.onPrimaryContainer }]}>{actionLabel}</Text>
          )}
        </Pressable>
      )}
    </View>
  );
}

export function SearchBox({
  value, onChangeText, placeholder,
}: {
  value: string;
  onChangeText: (t: string) => void;
  placeholder: string;
}) {
  const { colors } = useTheme();
  return (
    <View style={[styles.searchWrap, { backgroundColor: colors.surfaceContainer, borderColor: colors.borderSubtle }]}>
      <Ionicons name="search-outline" size={18} color={colors.onSurfaceVariant} />
      <TextInput
        style={[styles.searchInput, { color: colors.onSurface }]}
        placeholder={placeholder}
        placeholderTextColor={colors.onSurfaceVariant + '80'}
        value={value}
        onChangeText={onChangeText}
        returnKeyType="search"
        autoCapitalize="none"
        autoCorrect={false}
      />
      {value.length > 0 && (
        <Pressable onPress={() => onChangeText('')} hitSlop={8}>
          <Ionicons name="close-circle" size={18} color={colors.onSurfaceVariant} />
        </Pressable>
      )}
    </View>
  );
}

export function FilterChips<K extends string>({
  options, value, onChange,
}: {
  options: { key: K; label: string; count?: number }[];
  value: K;
  onChange: (k: K) => void;
}) {
  const { colors } = useTheme();
  return (
    <ScrollView
      horizontal
      showsHorizontalScrollIndicator={false}
      style={styles.chipScroll}
      contentContainerStyle={styles.chipRow}
    >
      {options.map((o) => {
        const active = value === o.key;
        return (
          <Pressable
            key={o.key}
            onPress={() => onChange(o.key)}
            style={[
              styles.chip,
              { borderColor: colors.borderSubtle, backgroundColor: colors.surfaceContainer },
              active && { backgroundColor: colors.primaryContainer, borderColor: colors.primaryContainer },
            ]}
          >
            <Text style={[styles.chipText, { color: active ? colors.onPrimaryContainer : colors.onSurfaceVariant }]}>
              {o.label}{o.count !== undefined ? `  ${o.count}` : ''}
            </Text>
          </Pressable>
        );
      })}
    </ScrollView>
  );
}

export function Pill({ label, color }: { label: string; color: string }) {
  return (
    <View style={[styles.pill, { backgroundColor: withAlpha(color, '22') }]}>
      <Text style={[styles.pillText, { color }]}>{label}</Text>
    </View>
  );
}

/** List row: coloured left edge, two text lines, pills, optional trailing node. */
export function RecordRow({
  edge, title, subtitle, pills, trailing, onPress,
}: {
  edge: string;
  title: string;
  subtitle?: string;
  pills?: { label: string; color: string }[];
  trailing?: React.ReactNode;
  onPress: () => void;
}) {
  const { colors } = useTheme();
  return (
    <Pressable
      onPress={onPress}
      style={({ pressed }) => [
        styles.row,
        { backgroundColor: colors.surfaceContainer, borderColor: colors.borderSubtle, opacity: pressed ? 0.85 : 1 },
      ]}
    >
      <View style={[styles.edge, { backgroundColor: edge }]} />
      <View style={styles.rowMain}>
        <Text style={[styles.rowTitle, { color: colors.onSurface }]} numberOfLines={1}>{title}</Text>
        {!!subtitle && (
          <Text style={[styles.rowSub, { color: colors.onSurfaceVariant }]} numberOfLines={2}>{subtitle}</Text>
        )}
        {!!pills?.length && (
          <View style={styles.pills}>
            {pills.map((p, i) => <Pill key={`${p.label}-${i}`} label={p.label} color={p.color} />)}
          </View>
        )}
      </View>
      {trailing ?? <Ionicons name="chevron-forward" size={16} color={colors.onSurfaceVariant} />}
    </Pressable>
  );
}

/** Loading / error / empty states shared by the four list screens. */
export function ListState({
  loading, error, empty, emptyText, onRetry,
}: {
  loading: boolean;
  error: string | null;
  empty: boolean;
  emptyText: string;
  onRetry: () => void;
}) {
  const { colors } = useTheme();
  if (loading) {
    return <ActivityIndicator color={colors.primaryContainer} style={{ paddingVertical: Spacing.xl }} />;
  }
  return (
    <>
      {!!error && (
        <View style={[styles.errorBox, { borderColor: colors.error, backgroundColor: withAlpha(colors.error, '14') }]}>
          <Text style={[styles.errorText, { color: colors.error }]}>{error}</Text>
          <Pressable onPress={onRetry} hitSlop={8}>
            <Text style={[styles.errorRetry, { color: colors.error }]}>Retry</Text>
          </Pressable>
        </View>
      )}
      {empty && !error && (
        <Text style={[styles.empty, { color: colors.onSurfaceVariant }]}>{emptyText}</Text>
      )}
    </>
  );
}

// ════════════════════════════════════════════════════════════════════════════
// Popups
// ════════════════════════════════════════════════════════════════════════════

/** Centred card popup with a scrollable body (forms are taller than the
 *  one-field popups elsewhere in the app). */
export function FormModal({
  visible, title, subtitle, busy, onClose, children, footer,
}: {
  visible: boolean;
  title: string;
  subtitle?: string;
  busy?: boolean;
  onClose: () => void;
  children: React.ReactNode;
  footer: React.ReactNode;
}) {
  const { colors } = useTheme();
  const insets = useSafeAreaInsets();
  return (
    <Modal
      visible={visible}
      transparent
      animationType="fade"
      onRequestClose={() => { if (!busy) onClose(); }}
      statusBarTranslucent
    >
      <KeyboardAvoidingView style={{ flex: 1 }} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
        <Pressable style={styles.backdrop} onPress={() => { if (!busy) onClose(); }}>
          <Pressable
            style={[
              styles.card,
              { backgroundColor: colors.surfaceContainerHigh, maxHeight: '90%', marginTop: insets.top, marginBottom: insets.bottom },
            ]}
            onPress={() => {}}
          >
            <Text style={[styles.cardTitle, { color: colors.onSurface }]}>{title}</Text>
            {!!subtitle && <Text style={[styles.cardSub, { color: colors.onSurfaceVariant }]}>{subtitle}</Text>}
            <ScrollView
              style={styles.cardScroll}
              contentContainerStyle={{ gap: Spacing.xs, paddingBottom: Spacing.xs }}
              keyboardShouldPersistTaps="handled"
              showsVerticalScrollIndicator={false}
            >
              {children}
            </ScrollView>
            <View style={styles.buttonRow}>{footer}</View>
          </Pressable>
        </Pressable>
      </KeyboardAvoidingView>
    </Modal>
  );
}

/** Inline "are you sure?" step shown inside a RecordSheet's action area —
 *  used instead of a second popup, because stacking two Modals is unreliable
 *  on iOS. */
export function ConfirmBar({
  message, confirmLabel, danger, busy, error, onConfirm, onCancel,
}: {
  message: string;
  confirmLabel: string;
  danger?: boolean;
  busy: boolean;
  error: string | null;
  onConfirm: () => void;
  onCancel: () => void;
}) {
  const { colors } = useTheme();
  return (
    <View style={{ flex: 1, gap: Spacing.xs }}>
      <Text style={[styles.body, { color: colors.onSurface }]}>{message}</Text>
      {!!error && <Text style={[styles.error, { color: colors.error }]}>{error}</Text>}
      <View style={styles.confirmButtons}>
        <SecondaryButton label="Back" onPress={onCancel} disabled={busy} flex />
        <PrimaryButton label={confirmLabel} onPress={onConfirm} loading={busy} danger={danger} flex />
      </View>
    </View>
  );
}

/**
 * Bottom sheet that lists EVERY field of a record as key / value rows.
 * The row shapes aren't confirmed yet, so this is how an admin can still read
 * everything the backend sent. `actions` renders under the list.
 */
export function RecordSheet({
  visible, title, subtitle, record, hiddenKeys = [], onClose, actions,
}: {
  visible: boolean;
  title: string;
  subtitle?: string;
  record: Record<string, unknown> | null;
  hiddenKeys?: string[];
  onClose: () => void;
  actions?: React.ReactNode;
}) {
  const { colors } = useTheme();
  const insets = useSafeAreaInsets();
  const entries = record
    ? Object.entries(record).filter(([k]) => !hiddenKeys.includes(k))
    : [];
  return (
    <Modal visible={visible} transparent animationType="slide" onRequestClose={onClose} statusBarTranslucent>
      <KeyboardAvoidingView style={{ flex: 1 }} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
      <Pressable style={styles.sheetBackdrop} onPress={onClose}>
        <Pressable
          style={[
            styles.sheet,
            { backgroundColor: colors.surfaceContainerHigh, paddingBottom: insets.bottom + Spacing.md },
          ]}
          onPress={() => {}}
        >
          <View style={[styles.grabber, { backgroundColor: colors.borderSubtle }]} />
          <View style={styles.sheetHead}>
            <View style={{ flex: 1 }}>
              <Text style={[styles.cardTitle, { color: colors.onSurface }]} numberOfLines={1}>{title}</Text>
              {!!subtitle && <Text style={[styles.cardSub, { color: colors.onSurfaceVariant }]} numberOfLines={2}>{subtitle}</Text>}
            </View>
            <Pressable onPress={onClose} hitSlop={10}>
              <Ionicons name="close" size={22} color={colors.onSurfaceVariant} />
            </Pressable>
          </View>
          <ScrollView style={{ maxHeight: 420 }} showsVerticalScrollIndicator={false}>
            {entries.map(([key, value]) => (
              <View key={key} style={[styles.kvRow, { borderTopColor: colors.borderSubtle }]}>
                <Text style={[styles.kvKey, { color: colors.onSurfaceVariant }]}>{humanize(key)}</Text>
                <Text style={[styles.kvValue, { color: colors.onSurface }]} selectable>{displayValue(value)}</Text>
              </View>
            ))}
          </ScrollView>
          {!!actions && <View style={styles.sheetActions}>{actions}</View>}
        </Pressable>
      </Pressable>
      </KeyboardAvoidingView>
    </Modal>
  );
}

// ════════════════════════════════════════════════════════════════════════════
// Form fields
// ════════════════════════════════════════════════════════════════════════════

export function FieldLabel({ children }: { children: React.ReactNode }) {
  const { colors } = useTheme();
  return <Text style={[styles.fieldLabel, { color: colors.onSurfaceVariant }]}>{children}</Text>;
}

export function Hint({ children }: { children: React.ReactNode }) {
  const { colors } = useTheme();
  return <Text style={[styles.hint, { color: colors.onSurfaceVariant }]}>{children}</Text>;
}

export function ErrorText({ message }: { message: string | null }) {
  const { colors } = useTheme();
  if (!message) return null;
  return <Text style={[styles.error, { color: colors.error }]}>{message}</Text>;
}

export function TextField({
  label, value, onChangeText, placeholder, hint, multiline, keyboardType, editable = true, autoCapitalize = 'none',
}: {
  label: string;
  value: string;
  onChangeText: (t: string) => void;
  placeholder?: string;
  hint?: string;
  multiline?: boolean;
  keyboardType?: 'default' | 'number-pad' | 'email-address';
  editable?: boolean;
  autoCapitalize?: 'none' | 'sentences';
}) {
  const { colors } = useTheme();
  return (
    <View style={{ gap: 4 }}>
      <FieldLabel>{label}</FieldLabel>
      <TextInput
        style={[
          multiline ? styles.textArea : styles.input,
          { color: colors.onSurface, backgroundColor: colors.surface, borderColor: colors.borderSubtle },
        ]}
        placeholder={placeholder}
        placeholderTextColor={colors.onSurfaceVariant + '80'}
        value={value}
        onChangeText={onChangeText}
        multiline={multiline}
        keyboardType={keyboardType}
        editable={editable}
        autoCapitalize={autoCapitalize}
        autoCorrect={false}
      />
      {!!hint && <Hint>{hint}</Hint>}
    </View>
  );
}

/** Single-choice chips inside a form. */
export function ChipSelect<K extends string>({
  label, options, value, onChange, disabled,
}: {
  label: string;
  options: { key: K; label: string }[];
  value: K;
  onChange: (k: K) => void;
  disabled?: boolean;
}) {
  const { colors } = useTheme();
  return (
    <View style={{ gap: 6 }}>
      <FieldLabel>{label}</FieldLabel>
      <View style={styles.chipWrap}>
        {options.map((o) => {
          const active = value === o.key;
          return (
            <Pressable
              key={o.key}
              disabled={disabled}
              onPress={() => onChange(o.key)}
              style={[
                styles.chip,
                { borderColor: colors.borderSubtle, backgroundColor: colors.surface },
                active && { backgroundColor: colors.primaryContainer, borderColor: colors.primaryContainer },
              ]}
            >
              <Text style={[styles.chipText, { color: active ? colors.onPrimaryContainer : colors.onSurfaceVariant }]}>
                {o.label}
              </Text>
            </Pressable>
          );
        })}
      </View>
    </View>
  );
}

export function SwitchRow({
  label, hint, value, onChange, disabled,
}: {
  label: string;
  hint?: string;
  value: boolean;
  onChange: (v: boolean) => void;
  disabled?: boolean;
}) {
  const { colors } = useTheme();
  return (
    <View style={[styles.switchRow, { borderColor: colors.borderSubtle, backgroundColor: colors.surface }]}>
      <View style={{ flex: 1, gap: 2 }}>
        <Text style={[styles.switchLabel, { color: colors.onSurface }]}>{label}</Text>
        {!!hint && <Hint>{hint}</Hint>}
      </View>
      <Switch
        value={value}
        onValueChange={onChange}
        disabled={disabled}
        trackColor={{ true: colors.primaryContainer, false: colors.borderSubtle }}
      />
    </View>
  );
}

export function Stepper({
  label, value, min, max, onChange, hint,
}: {
  label: string;
  value: number;
  min: number;
  max: number;
  onChange: (n: number) => void;
  hint?: string;
}) {
  const { colors } = useTheme();
  return (
    <View style={{ gap: 4 }}>
      <FieldLabel>{label}</FieldLabel>
      <View style={styles.stepperRow}>
        <Pressable
          onPress={() => onChange(Math.max(min, value - 1))}
          disabled={value <= min}
          style={[styles.stepBtn, { borderColor: colors.borderSubtle, opacity: value <= min ? 0.4 : 1 }]}
        >
          <Ionicons name="remove" size={18} color={colors.onSurface} />
        </Pressable>
        <Text style={[styles.stepValue, { color: colors.onSurface }]}>{value}</Text>
        <Pressable
          onPress={() => onChange(Math.min(max, value + 1))}
          disabled={value >= max}
          style={[styles.stepBtn, { borderColor: colors.borderSubtle, opacity: value >= max ? 0.4 : 1 }]}
        >
          <Ionicons name="add" size={18} color={colors.onSurface} />
        </Pressable>
      </View>
      {!!hint && <Hint>{hint}</Hint>}
    </View>
  );
}

/** Tap-to-pick field (user / business pickers). Shows the chosen value or a placeholder. */
export function PickerField({
  label, valueText, placeholder, onPress, onClear,
}: {
  label: string;
  valueText: string;
  placeholder: string;
  onPress: () => void;
  onClear?: () => void;
}) {
  const { colors } = useTheme();
  const has = valueText.length > 0;
  return (
    <View style={{ gap: 4 }}>
      <FieldLabel>{label}</FieldLabel>
      <Pressable
        onPress={onPress}
        style={[styles.pickerField, { backgroundColor: colors.surface, borderColor: colors.borderSubtle }]}
      >
        <Ionicons name="person-circle-outline" size={18} color={colors.onSurfaceVariant} />
        <Text
          style={[styles.pickerText, { color: has ? colors.onSurface : colors.onSurfaceVariant + '80' }]}
          numberOfLines={1}
        >
          {has ? valueText : placeholder}
        </Text>
        {has && !!onClear ? (
          <Pressable onPress={onClear} hitSlop={8}>
            <Ionicons name="close-circle" size={18} color={colors.onSurfaceVariant} />
          </Pressable>
        ) : (
          <Ionicons name="chevron-forward" size={16} color={colors.onSurfaceVariant} />
        )}
      </Pressable>
    </View>
  );
}

// ════════════════════════════════════════════════════════════════════════════

const styles = StyleSheet.create({
  header: {
    flexDirection: 'row', alignItems: 'center', gap: Spacing.xs,
    paddingHorizontal: Spacing.gutter, paddingVertical: Spacing.sm, borderBottomWidth: 1,
  },
  backBtn: { width: 32, height: 32, alignItems: 'center', justifyContent: 'center', marginLeft: -6 },
  headerText: { flex: 1, gap: 1 },
  headerTitle: { fontFamily: FontFamily.heading, fontSize: 20, fontWeight: '700', letterSpacing: -0.3 },
  headerSub: { fontFamily: FontFamily.body, fontSize: 12 },
  headerAction: {
    flexDirection: 'row', alignItems: 'center', gap: 4,
    paddingHorizontal: Spacing.sm, paddingVertical: 8, borderRadius: Radius.full,
  },
  headerActionText: { fontFamily: FontFamily.body, fontSize: 12, fontWeight: '700' },

  searchWrap: {
    flexDirection: 'row', alignItems: 'center', gap: Spacing.xs,
    borderWidth: 1, borderRadius: Radius.full, paddingHorizontal: Spacing.md, height: 44,
  },
  searchInput: { flex: 1, fontFamily: FontFamily.body, fontSize: 13, height: '100%' },

  // A horizontal ScrollView defaults to flexGrow:1, so beside a short / empty
  // list it soaks up the free height and the pills balloon. Never grow.
  chipScroll: { flexGrow: 0 },
  chipRow: { gap: 8, paddingHorizontal: Spacing.gutter },
  chipWrap: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  chip: { paddingVertical: 8, paddingHorizontal: 14, borderRadius: 16, borderWidth: 1 },
  chipText: { fontFamily: FontFamily.mono, fontSize: 12, fontWeight: '500', letterSpacing: 0.3 },

  pill: { paddingHorizontal: 8, paddingVertical: 2, borderRadius: Radius.full },
  pillText: { fontFamily: FontFamily.body, fontSize: 10, fontWeight: '700' },

  row: {
    flexDirection: 'row', alignItems: 'center', gap: Spacing.sm,
    borderWidth: 1, borderRadius: Radius.lg, overflow: 'hidden', paddingRight: Spacing.sm,
  },
  edge: { width: 5, alignSelf: 'stretch' },
  rowMain: { flex: 1, gap: 3, paddingVertical: Spacing.sm },
  rowTitle: { fontFamily: FontFamily.heading, fontSize: 14, fontWeight: '700' },
  rowSub: { fontFamily: FontFamily.body, fontSize: 12, lineHeight: 16 },
  pills: { flexDirection: 'row', flexWrap: 'wrap', gap: 4, marginTop: 2 },

  errorBox: {
    flexDirection: 'row', alignItems: 'center', gap: Spacing.sm,
    borderWidth: 1, borderRadius: Radius.md, padding: Spacing.sm,
  },
  errorText: { flex: 1, fontFamily: FontFamily.body, fontSize: 12, lineHeight: 16 },
  errorRetry: { fontFamily: FontFamily.body, fontSize: 12, fontWeight: '700' },
  empty: { fontFamily: FontFamily.body, fontSize: 13, textAlign: 'center', marginTop: Spacing.lg },

  backdrop: {
    flex: 1, backgroundColor: 'rgba(0,0,0,0.5)', alignItems: 'center', justifyContent: 'center', padding: Spacing.lg,
  },
  card: { width: '100%', maxWidth: 440, borderRadius: Radius.lg, padding: Spacing.md, gap: Spacing.xs },
  cardTitle: { fontFamily: FontFamily.heading, fontSize: 17, fontWeight: '700' },
  cardSub: { fontFamily: FontFamily.body, fontSize: 12, marginTop: 2 },
  cardScroll: { flexGrow: 0, marginTop: Spacing.xs },
  body: { fontFamily: FontFamily.body, fontSize: 13, lineHeight: 18 },
  buttonRow: { flexDirection: 'row', justifyContent: 'flex-end', gap: Spacing.sm, marginTop: Spacing.sm },

  sheetBackdrop: { flex: 1, backgroundColor: 'rgba(0,0,0,0.5)', justifyContent: 'flex-end' },
  sheet: {
    borderTopLeftRadius: Radius.xl, borderTopRightRadius: Radius.xl,
    paddingHorizontal: Spacing.md, paddingTop: Spacing.xs, gap: Spacing.xs,
  },
  grabber: { alignSelf: 'center', width: 40, height: 4, borderRadius: 2, marginBottom: Spacing.xs },
  sheetHead: { flexDirection: 'row', alignItems: 'flex-start', gap: Spacing.sm },
  sheetActions: { flexDirection: 'row', gap: Spacing.sm, marginTop: Spacing.sm },
  confirmButtons: { flexDirection: 'row', gap: Spacing.sm },
  kvRow: { paddingVertical: Spacing.xs, borderTopWidth: StyleSheet.hairlineWidth, gap: 2 },
  kvKey: { fontFamily: FontFamily.mono, fontSize: 10, letterSpacing: 0.4, textTransform: 'uppercase' },
  kvValue: { fontFamily: FontFamily.body, fontSize: 13, lineHeight: 18 },

  fieldLabel: { fontFamily: FontFamily.body, fontSize: 12, fontWeight: '600', marginTop: Spacing.xs },
  hint: { fontFamily: FontFamily.body, fontSize: 11, lineHeight: 15 },
  error: { fontFamily: FontFamily.body, fontSize: 12, lineHeight: 16, marginTop: Spacing.xs },
  input: {
    fontFamily: FontFamily.body, fontSize: 14, borderWidth: 1, borderRadius: Radius.md,
    paddingHorizontal: Spacing.sm, paddingVertical: Spacing.sm,
  },
  textArea: {
    fontFamily: FontFamily.body, fontSize: 14, borderWidth: 1, borderRadius: Radius.md,
    paddingHorizontal: Spacing.sm, paddingVertical: Spacing.sm, minHeight: 80, textAlignVertical: 'top',
  },
  switchRow: {
    flexDirection: 'row', alignItems: 'center', gap: Spacing.sm,
    borderWidth: 1, borderRadius: Radius.md, padding: Spacing.sm, marginTop: Spacing.xs,
  },
  switchLabel: { fontFamily: FontFamily.body, fontSize: 14, fontWeight: '700' },
  stepperRow: { flexDirection: 'row', alignItems: 'center', gap: Spacing.sm },
  stepBtn: { width: 36, height: 36, borderRadius: 18, borderWidth: 1, alignItems: 'center', justifyContent: 'center' },
  stepValue: { fontFamily: FontFamily.heading, fontSize: 20, fontWeight: '700', minWidth: 32, textAlign: 'center' },
  pickerField: {
    flexDirection: 'row', alignItems: 'center', gap: Spacing.xs,
    borderWidth: 1, borderRadius: Radius.md, paddingHorizontal: Spacing.sm, paddingVertical: Spacing.sm,
  },
  pickerText: { flex: 1, fontFamily: FontFamily.body, fontSize: 14 },

  primaryBtn: {
    borderRadius: Radius.full, paddingHorizontal: Spacing.md, paddingVertical: Spacing.sm,
    minWidth: 96, alignItems: 'center', justifyContent: 'center',
  },
  primaryBtnText: { fontFamily: FontFamily.body, fontSize: 13, fontWeight: '700' },
  secondaryBtn: {
    flexDirection: 'row', alignItems: 'center', gap: 6, borderWidth: 1,
    borderRadius: Radius.full, paddingHorizontal: Spacing.md, paddingVertical: Spacing.sm,
  },
  secondaryBtnText: { fontFamily: FontFamily.body, fontSize: 13, fontWeight: '600' },
});
