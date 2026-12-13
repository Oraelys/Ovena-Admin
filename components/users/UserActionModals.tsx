/**
 * components/users/UserActionModals.tsx
 *
 * Two self-contained popups for user-account actions. Each calls the API
 * itself (via services/actionsApi.ts) so a screen only needs a `visible`
 * flag and the user's id:
 *
 *   <ResetPasswordModal> — POST /api/admin/users/{id}/reset-password/
 *       Admin can type a custom password, or leave it blank and the server
 *       generates a secure 12-character one. The resulting password is
 *       shown ONCE in the result view (with a Share button) — it is never
 *       logged or stored by the app.
 *
 *   <UserStatusModal> — PATCH /api/admin/users/{id}/status/
 *       The endpoint takes a boolean (is_active), so the popup is: an
 *       "Account active" switch first, then the reason typed beneath it.
 *       Save is disabled until the switch differs from the current state.
 *       A reason is required when setting the account INACTIVE (client-side
 *       rule — it becomes the audit trail); optional when setting it active.
 *       On success the reason is saved via utils/userStatusNotes so the
 *       screens can display it, and onChanged(newIsActive) tells the calling
 *       screen to update behind the popup.
 *
 * Role gating (reset: SUPPORT/SUPERVISOR/ADMIN/OWNER; status:
 * SUPERVISOR/ADMIN/OWNER/OPERATIONS) is enforced by the server — a 403
 * shows up as the inline error inside the popup.
 */

import { Ionicons } from "@expo/vector-icons";
import React, { useEffect, useState } from "react";
import {
  ActivityIndicator,
  KeyboardAvoidingView,
  Modal,
  Platform,
  Pressable,
  Share,
  StyleSheet,
  Switch,
  Text,
  TextInput,
  View,
} from "react-native";

import { FontFamily, Radius, Spacing } from "@/constants/theme";
import { useAuth } from "@/context/AuthContext";
import { useTheme } from "@/context/ThemeContext";
import {
  resetUserPassword,
  updateUserStatus,
  UserActionsApiError,
} from "@/services/actionsApi";
import {
  ResetPasswordResponse,
  UpdateUserStatusResponse,
} from "@/types/userActions";
import { saveUserStatusNote } from "@/utils/userStatusNotes";

type Colors = ReturnType<typeof useTheme>["colors"];

// ════════════════════════════════════════════════════════════════════════════
// Reset password
// ════════════════════════════════════════════════════════════════════════════

export function ResetPasswordModal({
  visible,
  userId,
  userLabel,
  onClose,
}: {
  visible: boolean;
  userId: number | string;
  userLabel: string;
  onClose: () => void;
}) {
  const { colors } = useTheme();
  const { tokens } = useAuth();
  const [password, setPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [result, setResult] = useState<ResetPasswordResponse | null>(null);

  useEffect(() => {
    if (visible) {
      setPassword("");
      setShowPassword(false);
      setSubmitting(false);
      setError(null);
      setResult(null);
    }
  }, [visible]);

  const submit = async () => {
    if (!tokens?.accessToken) return;
    setSubmitting(true);
    setError(null);
    try {
      const res = await resetUserPassword(userId, password, tokens.accessToken);
      setResult(res);
      setPassword("");
    } catch (err) {
      setError(
        err instanceof UserActionsApiError
          ? err.message
          : "Could not reset the password.",
      );
    } finally {
      setSubmitting(false);
    }
  };

  const sharePassword = () => {
    if (!result) return;
    Share.share({
      message: `Your temporary password: ${result.temporary_password}`,
    }).catch(() => {});
  };

  return (
    <ModalShell
      visible={visible}
      busy={submitting}
      onClose={onClose}
      colors={colors}
    >
      {result ? (
        <>
          <Text style={[styles.title, { color: colors.onSurface }]}>
            Password reset
          </Text>
          <Text style={[styles.body, { color: colors.onSurfaceVariant }]}>
            {result.detail}
          </Text>

          <View
            style={[
              styles.secretBox,
              {
                backgroundColor: colors.surface,
                borderColor: colors.borderSubtle,
              },
            ]}
          >
            <Text
              style={[styles.fieldLabel, { color: colors.onSurfaceVariant }]}
            >
              Temporary password
            </Text>
            <Text
              style={[styles.secret, { color: colors.onSurface }]}
              selectable
            >
              {result.temporary_password}
            </Text>
          </View>
          <Text style={[styles.hint, { color: colors.onSurfaceVariant }]}>
            Shown once. Share it with the user now — you won't be able to see it
            again after closing this.
          </Text>

          <View style={styles.buttonRow}>
            <SecondaryButton
              label="Share"
              icon="share-outline"
              onPress={sharePassword}
              colors={colors}
            />
            <PrimaryButton label="Done" onPress={onClose} colors={colors} />
          </View>
        </>
      ) : (
        <>
          <Text style={[styles.title, { color: colors.onSurface }]}>
            Reset password
          </Text>
          <Text
            style={[styles.body, { color: colors.onSurfaceVariant }]}
            numberOfLines={2}
          >
            For {userLabel}
          </Text>

          <Text style={[styles.fieldLabel, { color: colors.onSurfaceVariant }]}>
            New password (optional)
          </Text>
          <View
            style={[
              styles.inputWrap,
              {
                backgroundColor: colors.surface,
                borderColor: colors.borderSubtle,
              },
            ]}
          >
            <TextInput
              style={[styles.input, { color: colors.onSurface }]}
              placeholder="Leave blank to auto-generate"
              placeholderTextColor={colors.onSurfaceVariant + "80"}
              value={password}
              onChangeText={setPassword}
              secureTextEntry={!showPassword}
              autoCapitalize="none"
              autoCorrect={false}
              editable={!submitting}
            />
            <Pressable onPress={() => setShowPassword((s) => !s)} hitSlop={8}>
              <Ionicons
                name={showPassword ? "eye-off-outline" : "eye-outline"}
                size={18}
                color={colors.onSurfaceVariant}
              />
            </Pressable>
          </View>
          <Text style={[styles.hint, { color: colors.onSurfaceVariant }]}>
            Blank = the server generates a secure 12-character password for you
            to share.
          </Text>

          {!!error && (
            <Text style={[styles.error, { color: colors.error }]}>{error}</Text>
          )}

          <View style={styles.buttonRow}>
            <SecondaryButton
              label="Cancel"
              onPress={onClose}
              disabled={submitting}
              colors={colors}
            />
            <PrimaryButton
              label="Reset password"
              onPress={submit}
              loading={submitting}
              colors={colors}
            />
          </View>
        </>
      )}
    </ModalShell>
  );
}

// ════════════════════════════════════════════════════════════════════════════
// Account status (active switch + reason)
// ════════════════════════════════════════════════════════════════════════════

export function UserStatusModal({
  visible,
  userId,
  userLabel,
  isActive,
  onClose,
  onChanged,
}: {
  visible: boolean;
  userId: number | string;
  userLabel: string;
  /** The account's CURRENT is_active — the switch starts here. */
  isActive: boolean;
  onClose: () => void;
  onChanged: (newIsActive: boolean) => void;
}) {
  const { colors } = useTheme();
  const { tokens } = useAuth();
  const [nextActive, setNextActive] = useState(isActive);
  const [startedActive, setStartedActive] = useState(isActive);
  const [reason, setReason] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [result, setResult] = useState<UpdateUserStatusResponse | null>(null);

  // Captured when the popup opens, so the form doesn't shift underneath
  // the admin when the parent updates `isActive` after a successful save.
  useEffect(() => {
    if (visible) {
      setNextActive(isActive);
      setStartedActive(isActive);
      setReason("");
      setSubmitting(false);
      setError(null);
      setResult(null);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [visible]);

  const changed = nextActive !== startedActive;
  const goingInactive = !nextActive;

  const submit = async () => {
    if (!tokens?.accessToken || !changed) return;
    if (goingInactive && !reason.trim()) {
      setError("A reason is required when setting an account to inactive.");
      return;
    }
    setSubmitting(true);
    setError(null);
    try {
      const res = await updateUserStatus(
        userId,
        { is_active: nextActive, reason },
        tokens.accessToken,
      );
      const finalActive = res.is_active ?? nextActive;
      const finalReason = (res.reason ?? reason).trim();
      await saveUserStatusNote(userId, {
        isActive: finalActive,
        reason: finalReason,
      });
      setResult({ ...res, is_active: finalActive, reason: finalReason });
      onChanged(finalActive);
    } catch (err) {
      setError(
        err instanceof UserActionsApiError
          ? err.message
          : "Could not change the account status.",
      );
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <ModalShell
      visible={visible}
      busy={submitting}
      onClose={onClose}
      colors={colors}
    >
      {result ? (
        <>
          <View style={styles.resultIconRow}>
            <Ionicons
              name="checkmark-circle"
              size={22}
              color={colors.success}
            />
            <Text
              style={[
                styles.title,
                { color: colors.onSurface, marginBottom: 0 },
              ]}
            >
              Status updated
            </Text>
          </View>
          <Text style={[styles.body, { color: colors.onSurfaceVariant }]}>
            The account is now {result.is_active ? "active" : "inactive"}.
          </Text>
          {!!result.reason && (
            <View
              style={[
                styles.secretBox,
                {
                  backgroundColor: colors.surface,
                  borderColor: colors.borderSubtle,
                },
              ]}
            >
              <Text
                style={[
                  styles.fieldLabel,
                  { color: colors.onSurfaceVariant, marginTop: 0 },
                ]}
              >
                Reason
              </Text>
              <Text
                style={[styles.reasonText, { color: colors.onSurface }]}
                selectable
              >
                {result.reason}
              </Text>
            </View>
          )}
          <View style={styles.buttonRow}>
            <PrimaryButton label="Done" onPress={onClose} colors={colors} />
          </View>
        </>
      ) : (
        <>
          <Text style={[styles.title, { color: colors.onSurface }]}>
            Account status
          </Text>
          <Text
            style={[styles.body, { color: colors.onSurfaceVariant }]}
            numberOfLines={2}
          >
            {userLabel}
          </Text>

          <View
            style={[
              styles.switchRow,
              {
                backgroundColor: colors.surface,
                borderColor: colors.borderSubtle,
              },
            ]}
          >
            <View style={styles.switchText}>
              <Text style={[styles.switchLabel, { color: colors.onSurface }]}>
                Account active
              </Text>
              <Text style={[styles.hint, { color: colors.onSurfaceVariant }]}>
                {nextActive
                  ? "Active — the account works normally."
                  : "Inactive — the account is switched off until set active again."}
              </Text>
              <Text style={[styles.hint, { color: colors.onSurfaceVariant }]}>
                Currently {startedActive ? "active" : "inactive"}.
              </Text>
            </View>
            <Switch
              value={nextActive}
              onValueChange={(v) => {
                setNextActive(v);
                setError(null);
              }}
              disabled={submitting}
              trackColor={{
                false: colors.surfaceContainerHigh,
                true: colors.primaryContainer,
              }}
              thumbColor={colors.surface}
            />
          </View>

          <Text style={[styles.fieldLabel, { color: colors.onSurfaceVariant }]}>
            {goingInactive ? "Reason (required)" : "Reason (optional)"}
          </Text>
          <TextInput
            style={[
              styles.textArea,
              {
                color: colors.onSurface,
                backgroundColor: colors.surface,
                borderColor: colors.borderSubtle,
              },
            ]}
            placeholder={
              goingInactive
                ? "e.g. Multiple chargeback disputes reported."
                : "e.g. Dispute resolved."
            }
            placeholderTextColor={colors.onSurfaceVariant + "80"}
            value={reason}
            onChangeText={setReason}
            multiline
            numberOfLines={3}
            editable={!submitting}
          />

          {!changed && (
            <Text style={[styles.hint, { color: colors.onSurfaceVariant }]}>
              Flip the switch to change the status.
            </Text>
          )}
          {!!error && (
            <Text style={[styles.error, { color: colors.error }]}>{error}</Text>
          )}

          <View style={styles.buttonRow}>
            <SecondaryButton
              label="Cancel"
              onPress={onClose}
              disabled={submitting}
              colors={colors}
            />
            <PrimaryButton
              label="Save status"
              onPress={submit}
              loading={submitting}
              disabled={!changed}
              danger={changed && goingInactive}
              colors={colors}
            />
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
  visible,
  busy,
  onClose,
  colors,
  children,
}: {
  visible: boolean;
  busy: boolean;
  onClose: () => void;
  colors: Colors;
  children: React.ReactNode;
}) {
  return (
    <Modal
      visible={visible}
      transparent
      animationType="fade"
      onRequestClose={() => !busy && onClose()}
    >
      <KeyboardAvoidingView
        style={styles.flex}
        behavior={Platform.OS === "ios" ? "padding" : undefined}
      >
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
  label,
  onPress,
  loading,
  disabled,
  danger,
  colors,
}: {
  label: string;
  onPress: () => void;
  loading?: boolean;
  disabled?: boolean;
  danger?: boolean;
  colors: Colors;
}) {
  const bg = danger ? colors.error : colors.primaryContainer;
  const fg = danger ? "#FFFFFF" : colors.onPrimaryContainer;
  return (
    <Pressable
      onPress={onPress}
      disabled={loading || disabled}
      style={[
        styles.primaryBtn,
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

function SecondaryButton({
  label,
  icon,
  onPress,
  disabled,
  colors,
}: {
  label: string;
  icon?: keyof typeof Ionicons.glyphMap;
  onPress: () => void;
  disabled?: boolean;
  colors: Colors;
}) {
  return (
    <Pressable
      onPress={onPress}
      disabled={disabled}
      style={[
        styles.secondaryBtn,
        { borderColor: colors.borderSubtle, opacity: disabled ? 0.5 : 1 },
      ]}
    >
      {!!icon && <Ionicons name={icon} size={16} color={colors.onSurface} />}
      <Text style={[styles.secondaryBtnText, { color: colors.onSurface }]}>
        {label}
      </Text>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  backdrop: {
    flex: 1,
    backgroundColor: "rgba(0,0,0,0.5)",
    alignItems: "center",
    justifyContent: "center",
    padding: Spacing.lg,
  },
  card: {
    width: "100%",
    maxWidth: 420,
    borderRadius: Radius.lg,
    padding: Spacing.md,
    gap: Spacing.xs,
  },
  title: {
    fontFamily: FontFamily.heading,
    fontSize: 17,
    fontWeight: "700",
    marginBottom: 2,
  },
  body: { fontFamily: FontFamily.body, fontSize: 13, marginBottom: Spacing.xs },
  hint: { fontFamily: FontFamily.body, fontSize: 11, lineHeight: 15 },
  fieldLabel: {
    fontFamily: FontFamily.body,
    fontSize: 12,
    fontWeight: "600",
    marginTop: Spacing.xs,
  },
  error: {
    fontFamily: FontFamily.body,
    fontSize: 12,
    lineHeight: 16,
    marginTop: Spacing.xs,
  },

  inputWrap: {
    flexDirection: "row",
    alignItems: "center",
    gap: Spacing.xs,
    borderWidth: 1,
    borderRadius: Radius.md,
    paddingHorizontal: Spacing.sm,
  },
  input: {
    flex: 1,
    fontFamily: FontFamily.body,
    fontSize: 14,
    paddingVertical: Spacing.sm,
  },
  textArea: {
    fontFamily: FontFamily.body,
    fontSize: 14,
    borderWidth: 1,
    borderRadius: Radius.md,
    paddingHorizontal: Spacing.sm,
    paddingVertical: Spacing.sm,
    minHeight: 80,
    textAlignVertical: "top",
  },

  secretBox: {
    borderWidth: 1,
    borderRadius: Radius.md,
    padding: Spacing.sm,
    gap: 4,
    marginTop: Spacing.xs,
  },
  secret: {
    fontFamily: FontFamily.mono,
    fontSize: 18,
    fontWeight: "700",
    letterSpacing: 0.5,
  },

  switchRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: Spacing.sm,
    borderWidth: 1,
    borderRadius: Radius.md,
    padding: Spacing.sm,
    marginTop: Spacing.xs,
  },
  switchText: { flex: 1, gap: 2 },
  switchLabel: { fontFamily: FontFamily.body, fontSize: 14, fontWeight: "700" },
  reasonText: { fontFamily: FontFamily.body, fontSize: 13, lineHeight: 18 },

  resultIconRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: Spacing.xs,
    marginBottom: 2,
  },

  buttonRow: {
    flexDirection: "row",
    justifyContent: "flex-end",
    gap: Spacing.sm,
    marginTop: Spacing.md,
  },
  primaryBtn: {
    borderRadius: Radius.full,
    paddingHorizontal: Spacing.md,
    paddingVertical: Spacing.sm,
    minWidth: 96,
    alignItems: "center",
    justifyContent: "center",
  },
  primaryBtnText: {
    fontFamily: FontFamily.body,
    fontSize: 13,
    fontWeight: "700",
  },
  secondaryBtn: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
    borderWidth: 1,
    borderRadius: Radius.full,
    paddingHorizontal: Spacing.md,
    paddingVertical: Spacing.sm,
  },
  secondaryBtnText: {
    fontFamily: FontFamily.body,
    fontSize: 13,
    fontWeight: "600",
  },
});
