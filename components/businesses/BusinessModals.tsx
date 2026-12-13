/**
 * components/businesses/BusinessModals.tsx
 *
 * Two self-contained popups for a business. Each calls the API itself (via
 * services/actionsApi.ts), so a screen only needs a `visible` flag, the
 * business id and an `onApplied` / `onSaved` callback.
 *
 *   <BusinessStatusModal> — POST …/businesses/{id}/status/
 *       { business_id, action, reason }. The admin picks ONE of: approve,
 *       suspend, activate, feature, unfeature, hide, unhide, then types the
 *       reason. Reason is required for suspend and hide (client-side rule),
 *       optional for the rest. The business list exposes no current status,
 *       so every action is offered and the popup says so.
 *
 *   <BusinessCommissionModal> — POST …/businesses/{id}/commission/
 *       { business_id, commission_rate }. Rate is 0–100 with up to two
 *       decimals. The server's reply is sparse, so the screen re-fetches the
 *       commission after onSaved instead of trusting it.
 *
 * Role gating is enforced by the server (status: SUPERVISOR / ADMIN /
 * OPERATIONS / OWNER; commission POST: FINANCE / ADMIN / OWNER /
 * OPERATIONS) — a 403 appears as the inline error.
 */

import { Ionicons } from '@expo/vector-icons';
import React, { useEffect, useState } from 'react';
import {
  ActivityIndicator,
  KeyboardAvoidingView,
  Modal,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';

import { FontFamily, Radius, Spacing } from '@/constants/theme';
import { useAuth } from '@/context/AuthContext';
import { useTheme } from '@/context/ThemeContext';
import {
  BusinessActionsApiError,
  FinanceActionsApiError,
  setBusinessStatus,
  updateBusinessCommission,
} from '@/services/actionsApi';
import { BusinessStatusAction, BusinessStatusResponse } from '@/types/businessManagement';
import {
  BUSINESS_STATUS_ACTIONS,
  formatCommission,
  parseCommissionInput,
  statusActionMeta,
} from '@/utils/businesses';
import { withAlpha } from '@/utils/format';

type Colors = ReturnType<typeof useTheme>['colors'];

// ════════════════════════════════════════════════════════════════════════════
// Status
// ════════════════════════════════════════════════════════════════════════════

export function BusinessStatusModal({
  visible,
  businessId,
  businessName,
  onClose,
  onApplied,
}: {
  visible: boolean;
  businessId: number | string;
  businessName: string;
  onClose: () => void;
  onApplied: (action: BusinessStatusAction, reason: string, response: BusinessStatusResponse) => void;
}) {
  const { colors } = useTheme();
  const { tokens } = useAuth();
  const [action, setAction] = useState<BusinessStatusAction | null>(null);
  const [reason, setReason] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [done, setDone] = useState<{ action: BusinessStatusAction; reason: string } | null>(null);

  useEffect(() => {
    if (visible) {
      setAction(null);
      setReason('');
      setSubmitting(false);
      setError(null);
      setDone(null);
    }
  }, [visible]);

  const meta = action ? statusActionMeta(action) : null;

  const submit = async () => {
    if (!tokens?.accessToken || !action || !meta) return;
    if (meta.reasonRequired && !reason.trim()) {
      setError(`A reason is required to ${meta.label.toLowerCase()} a business.`);
      return;
    }
    setSubmitting(true);
    setError(null);
    try {
      const res = await setBusinessStatus(businessId, { action, reason }, tokens.accessToken);
      setDone({ action, reason: reason.trim() });
      onApplied(action, reason.trim(), res);
    } catch (err) {
      setError(
        err instanceof BusinessActionsApiError ? err.message : 'Could not apply the change. Nothing was changed.',
      );
    } finally {
      setSubmitting(false);
    }
  };

  const groups = ['Approval', 'Account', 'Visibility', 'Promotion'] as const;

  return (
    <ModalShell visible={visible} busy={submitting} onClose={onClose} colors={colors}>
      {done ? (
        <>
          <View style={styles.resultRow}>
            <Ionicons name="checkmark-circle" size={22} color={colors.success} />
            <Text style={[styles.title, { color: colors.onSurface, marginBottom: 0 }]}>Status updated</Text>
          </View>
          <Text style={[styles.body, { color: colors.onSurfaceVariant }]}>
            {statusActionMeta(done.action).label} applied to {businessName}.
          </Text>
          {!!done.reason && (
            <View style={[styles.reasonBox, { backgroundColor: colors.surface, borderColor: colors.borderSubtle }]}>
              <Text style={[styles.label, { color: colors.onSurfaceVariant, marginTop: 0 }]}>Reason</Text>
              <Text style={[styles.reasonText, { color: colors.onSurface }]} selectable>
                {done.reason}
              </Text>
            </View>
          )}
          <View style={styles.buttonRow}>
            <PrimaryButton label="Done" onPress={onClose} colors={colors} />
          </View>
        </>
      ) : (
        <>
          <Text style={[styles.title, { color: colors.onSurface }]}>Change business status</Text>
          <Text style={[styles.body, { color: colors.onSurfaceVariant }]} numberOfLines={2}>
            {businessName}
          </Text>
          <Text style={[styles.hint, { color: colors.onSurfaceVariant }]}>
            The business list doesn't show a current status, so every action is offered. Pick one, then type the reason.
          </Text>

          <ScrollView style={styles.actionScroll} showsVerticalScrollIndicator={false} keyboardShouldPersistTaps="handled">
            {groups.map((group) => (
              <View key={group} style={{ gap: 6 }}>
                <Text style={[styles.groupLabel, { color: colors.onSurfaceVariant }]}>{group}</Text>
                {BUSINESS_STATUS_ACTIONS.filter((a) => a.group === group).map((a) => {
                  const selected = action === a.key;
                  const accent = a.danger ? colors.error : colors.primaryContainer;
                  return (
                    <Pressable
                      key={a.key}
                      disabled={submitting}
                      onPress={() => {
                        setAction(a.key);
                        setError(null);
                      }}
                      style={[
                        styles.actionRow,
                        { borderColor: selected ? accent : colors.borderSubtle, backgroundColor: selected ? withAlpha(accent, '14') : colors.surface },
                      ]}
                    >
                      <Ionicons
                        name={selected ? 'radio-button-on' : 'radio-button-off'}
                        size={18}
                        color={selected ? accent : colors.onSurfaceVariant}
                      />
                      <View style={{ flex: 1 }}>
                        <Text style={[styles.actionLabel, { color: selected ? accent : colors.onSurface }]}>{a.label}</Text>
                        <Text style={[styles.hint, { color: colors.onSurfaceVariant }]}>{a.description}</Text>
                      </View>
                    </Pressable>
                  );
                })}
              </View>
            ))}
          </ScrollView>

          <Text style={[styles.label, { color: colors.onSurfaceVariant }]}>
            {meta ? (meta.reasonRequired ? 'Reason (required)' : 'Reason (optional)') : 'Reason'}
          </Text>
          <TextInput
            style={[
              styles.textArea,
              { color: colors.onSurface, backgroundColor: colors.surface, borderColor: colors.borderSubtle },
            ]}
            placeholder={meta ? 'Why are you doing this?' : 'Pick an action first'}
            placeholderTextColor={colors.onSurfaceVariant + '80'}
            value={reason}
            onChangeText={setReason}
            multiline
            numberOfLines={3}
            editable={!submitting && !!action}
          />

          {!!error && <Text style={[styles.error, { color: colors.error }]}>{error}</Text>}

          <View style={styles.buttonRow}>
            <SecondaryButton label="Cancel" onPress={onClose} disabled={submitting} colors={colors} />
            <PrimaryButton
              label={meta ? `Apply ${meta.label}` : 'Apply'}
              onPress={submit}
              loading={submitting}
              disabled={!action}
              danger={!!meta?.danger}
              colors={colors}
            />
          </View>
        </>
      )}
    </ModalShell>
  );
}

// ════════════════════════════════════════════════════════════════════════════
// Commission
// ════════════════════════════════════════════════════════════════════════════

export function BusinessCommissionModal({
  visible,
  businessId,
  businessName,
  currentRate,
  onClose,
  onSaved,
}: {
  visible: boolean;
  businessId: number | string;
  businessName: string;
  /** Current rate as last fetched (number or string); null if unknown. */
  currentRate: number | string | null;
  onClose: () => void;
  /** Called once the server accepts the change — re-fetch the commission here. */
  onSaved: () => void;
}) {
  const { colors } = useTheme();
  const { tokens } = useAuth();
  const [rateText, setRateText] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [saved, setSaved] = useState(false);

  useEffect(() => {
    if (visible) {
      setRateText(currentRate === null || currentRate === undefined ? '' : String(Number(currentRate)));
      setSubmitting(false);
      setError(null);
      setSaved(false);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [visible]);

  const submit = async () => {
    if (!tokens?.accessToken) return;
    const parsed = parseCommissionInput(rateText);
    if (!parsed.ok) {
      setError('Enter a rate between 0 and 100, with at most 2 decimal places.');
      return;
    }
    setSubmitting(true);
    setError(null);
    try {
      await updateBusinessCommission(businessId, parsed.value, tokens.accessToken);
      setSaved(true);
      onSaved();
    } catch (err) {
      setError(
        err instanceof FinanceActionsApiError ? err.message : 'Could not update the commission. Nothing was changed.',
      );
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <ModalShell visible={visible} busy={submitting} onClose={onClose} colors={colors}>
      {saved ? (
        <>
          <View style={styles.resultRow}>
            <Ionicons name="checkmark-circle" size={22} color={colors.success} />
            <Text style={[styles.title, { color: colors.onSurface, marginBottom: 0 }]}>Commission saved</Text>
          </View>
          <Text style={[styles.body, { color: colors.onSurfaceVariant }]}>
            The page now shows the rate the server reports for {businessName}.
          </Text>
          <View style={styles.buttonRow}>
            <PrimaryButton label="Done" onPress={onClose} colors={colors} />
          </View>
        </>
      ) : (
        <>
          <Text style={[styles.title, { color: colors.onSurface }]}>Edit commission</Text>
          <Text style={[styles.body, { color: colors.onSurfaceVariant }]} numberOfLines={2}>
            {businessName}
          </Text>
          <Text style={[styles.hint, { color: colors.onSurfaceVariant }]}>
            Current rate: {formatCommission(currentRate)}
          </Text>

          <Text style={[styles.label, { color: colors.onSurfaceVariant }]}>New rate (%)</Text>
          <TextInput
            style={[
              styles.input,
              { color: colors.onSurface, backgroundColor: colors.surface, borderColor: colors.borderSubtle },
            ]}
            placeholder="e.g. 12.5"
            placeholderTextColor={colors.onSurfaceVariant + '80'}
            keyboardType="decimal-pad"
            value={rateText}
            onChangeText={(v) => {
              setRateText(v);
              setError(null);
            }}
            editable={!submitting}
          />

          {!!error && <Text style={[styles.error, { color: colors.error }]}>{error}</Text>}

          <View style={styles.buttonRow}>
            <SecondaryButton label="Cancel" onPress={onClose} disabled={submitting} colors={colors} />
            <PrimaryButton label="Save rate" onPress={submit} loading={submitting} colors={colors} />
          </View>
        </>
      )}
    </ModalShell>
  );
}

// ════════════════════════════════════════════════════════════════════════════
// Shared pieces
// ════════════════════════════════════════════════════════════════════════════

function ModalShell({
  visible, busy, onClose, colors, children,
}: {
  visible: boolean;
  busy: boolean;
  onClose: () => void;
  colors: Colors;
  children: React.ReactNode;
}) {
  return (
    <Modal visible={visible} transparent animationType="fade" onRequestClose={() => !busy && onClose()}>
      <KeyboardAvoidingView style={styles.flex} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
        <Pressable style={styles.backdrop} onPress={() => !busy && onClose()}>
          <Pressable
            style={[styles.card, { backgroundColor: colors.surfaceContainer }]}
            onPress={(e) => e.stopPropagation()}
          >
            {children}
          </Pressable>
        </Pressable>
      </KeyboardAvoidingView>
    </Modal>
  );
}

function PrimaryButton({
  label, onPress, loading, disabled, danger, colors,
}: {
  label: string;
  onPress: () => void;
  loading?: boolean;
  disabled?: boolean;
  danger?: boolean;
  colors: Colors;
}) {
  const bg = danger ? colors.error : colors.primaryContainer;
  const fg = danger ? '#FFFFFF' : colors.onPrimaryContainer;
  return (
    <Pressable
      onPress={onPress}
      disabled={loading || disabled}
      style={[styles.primaryBtn, { backgroundColor: bg, opacity: loading ? 0.7 : disabled ? 0.4 : 1 }]}
    >
      {loading ? (
        <ActivityIndicator size="small" color={fg} />
      ) : (
        <Text style={[styles.primaryBtnText, { color: fg }]}>{label}</Text>
      )}
    </Pressable>
  );
}

function SecondaryButton({
  label, onPress, disabled, colors,
}: {
  label: string;
  onPress: () => void;
  disabled?: boolean;
  colors: Colors;
}) {
  return (
    <Pressable
      onPress={onPress}
      disabled={disabled}
      style={[styles.secondaryBtn, { borderColor: colors.borderSubtle, opacity: disabled ? 0.5 : 1 }]}
    >
      <Text style={[styles.secondaryBtnText, { color: colors.onSurface }]}>{label}</Text>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  backdrop: { flex: 1, backgroundColor: 'rgba(0,0,0,0.5)', alignItems: 'center', justifyContent: 'center', padding: Spacing.lg },
  card: { width: '100%', maxWidth: 440, borderRadius: Radius.lg, padding: Spacing.md, gap: Spacing.xs },
  title: { fontFamily: FontFamily.heading, fontSize: 17, fontWeight: '700', marginBottom: 2 },
  body: { fontFamily: FontFamily.body, fontSize: 13, marginBottom: 2 },
  hint: { fontFamily: FontFamily.body, fontSize: 11, lineHeight: 15 },
  label: { fontFamily: FontFamily.body, fontSize: 12, fontWeight: '600', marginTop: Spacing.xs },
  error: { fontFamily: FontFamily.body, fontSize: 12, lineHeight: 16, marginTop: Spacing.xs },

  actionScroll: { maxHeight: 300, marginTop: Spacing.xs },
  groupLabel: { fontFamily: FontFamily.body, fontSize: 11, fontWeight: '700', marginTop: Spacing.xs },
  actionRow: { flexDirection: 'row', alignItems: 'center', gap: Spacing.sm, borderWidth: 1, borderRadius: Radius.md, padding: Spacing.sm },
  actionLabel: { fontFamily: FontFamily.body, fontSize: 14, fontWeight: '700' },

  input: {
    fontFamily: FontFamily.body, fontSize: 16, borderWidth: 1, borderRadius: Radius.md,
    paddingHorizontal: Spacing.sm, paddingVertical: Spacing.sm,
  },
  textArea: {
    fontFamily: FontFamily.body, fontSize: 14, borderWidth: 1, borderRadius: Radius.md,
    paddingHorizontal: Spacing.sm, paddingVertical: Spacing.sm, minHeight: 72, textAlignVertical: 'top',
  },
  reasonBox: { borderWidth: 1, borderRadius: Radius.md, padding: Spacing.sm, gap: 4, marginTop: Spacing.xs },
  reasonText: { fontFamily: FontFamily.body, fontSize: 13, lineHeight: 18 },
  resultRow: { flexDirection: 'row', alignItems: 'center', gap: Spacing.xs, marginBottom: 2 },

  buttonRow: { flexDirection: 'row', justifyContent: 'flex-end', gap: Spacing.sm, marginTop: Spacing.md },
  primaryBtn: { borderRadius: Radius.full, paddingHorizontal: Spacing.md, paddingVertical: Spacing.sm, minWidth: 96, alignItems: 'center', justifyContent: 'center' },
  primaryBtnText: { fontFamily: FontFamily.body, fontSize: 13, fontWeight: '700' },
  secondaryBtn: { borderWidth: 1, borderRadius: Radius.full, paddingHorizontal: Spacing.md, paddingVertical: Spacing.sm },
  secondaryBtnText: { fontFamily: FontFamily.body, fontSize: 13, fontWeight: '600' },
});