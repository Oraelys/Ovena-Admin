/**
 * app/ops/notifications/send.tsx
 *
 * Send a notification — wired to POST /api/admin/notifications/send/.
 *
 * Recipients (segmented control):
 *   Audience       — multi-select groups: All users, Customers, Drivers,
 *                    Businesses, Business admins, Business staff, Admins.
 *                    "All users" excludes the rest (it already covers them).
 *   Specific users — add by ID (paste one or many) and/or pick from the
 *                    users list. Opening this screen with ?userId=42
 *                    pre-fills a single recipient.
 *
 * Content: optional template (Flash Sale, Rain Discount, Restaurant Promo,
 * System Update — from types/ops), title, message. "Advanced" holds the
 * optional JSON data payload (sent as payload_json). A switch controls
 * `push`.
 *
 * Sending: validates → confirm dialog (who + what; "destructive" styling for
 * all-users sends) → POST. The body uses ONE of audience / audiences and ONE
 * of user_id / user_ids (utils/notifications.ts). The button is disabled
 * while in flight — the endpoint has no idempotency key, so a double-submit
 * would send twice.
 *
 * Feedback is a toast (hooks/useToast → components/support/Toast). On success
 * the title / message / payload are cleared (to prevent an accidental resend)
 * but recipients are kept.
 *
 * ⚠️ UNVERIFIED: the response shape is undocumented (logged), and the exact
 * meaning of `push: false` is assumed to be "don't send a device push".
 * notification_type is fixed to "system" — the only documented value.
 */

import { Ionicons } from "@expo/vector-icons";
import { Stack, useLocalSearchParams } from "expo-router";
import React, { useState } from "react";
import {
  ActivityIndicator,
  Alert,
  Pressable,
  ScrollView,
  StyleSheet,
  Switch,
  Text,
  TextInput,
  View,
} from "react-native";

import ScreenWrapper from "@/components/ScreenWrapper";
import { UserPickerModal } from "@/components/notifications/UserPickerModal";
import { Toast } from "@/components/support/Toast";
import { FontFamily, Radius, Spacing } from "@/constants/theme";
import { useAuth } from "@/context/AuthContext";
import { useTheme } from "@/context/ThemeContext";
import { useToast } from "@/hooks/useToast";
import {
  NotificationsActionsApiError,
  sendNotification,
} from "@/services/actionsApi";
import { PushAudience, SendNotificationBody } from "@/types/notifications";
import { NOTIFICATION_TEMPLATES } from "@/types/ops";
import {
  AUDIENCE_LABEL,
  AUDIENCE_ORDER,
  buildSendBody,
  parseUserIds,
  RecipientMode,
  recipientSummary,
  toggleAudience,
  validatePayload,
} from "@/utils/notifications";

type Colors = ReturnType<typeof useTheme>["colors"];

const AUDIENCE_ICON: Record<PushAudience, keyof typeof Ionicons.glyphMap> = {
  all: "globe-outline",
  customers: "person-outline",
  drivers: "bicycle-outline",
  businesses: "storefront-outline",
  business_admins: "briefcase-outline",
  business_staff: "people-outline",
  admins: "shield-checkmark-outline",
};

export default function SendNotificationScreen() {
  const { colors } = useTheme();
  const { tokens } = useAuth();
  const { userId: prefillUserId } = useLocalSearchParams<{ userId?: string }>();
  const { show, toastProps } = useToast();

  const prefill =
    prefillUserId && /^\d+$/.test(prefillUserId) ? Number(prefillUserId) : null;

  const [mode, setMode] = useState<RecipientMode>(
    prefill ? "users" : "audience",
  );
  const [audiences, setAudiences] = useState<PushAudience[]>(["all"]);
  const [userIds, setUserIds] = useState<number[]>(prefill ? [prefill] : []);
  const [idText, setIdText] = useState("");
  const [idError, setIdError] = useState<string | null>(null);
  const [pickerOpen, setPickerOpen] = useState(false);

  const [selectedTemplate, setSelectedTemplate] = useState<string | null>(null);
  const [title, setTitle] = useState("");
  const [body, setBody] = useState("");
  const [push, setPush] = useState(true);
  const [showAdvanced, setShowAdvanced] = useState(false);
  const [payloadText, setPayloadText] = useState("");
  const [sending, setSending] = useState(false);

  const payloadCheck = validatePayload(payloadText);
  const payloadError = !payloadCheck.ok ? payloadCheck.error : null;

  const input = { mode, audiences, userIds, title, body, payloadText, push };
  const summary = recipientSummary(input);
  const canSend = buildSendBody(input).ok && !sending;

  // ── recipients ──────────────────────────────────────────────────────────
  const addIds = () => {
    const { ids, invalid } = parseUserIds(idText);
    if (invalid.length > 0) {
      setIdError(
        `Not a valid user ID: ${invalid.slice(0, 3).join(", ")}${invalid.length > 3 ? "…" : ""}`,
      );
    } else {
      setIdError(null);
    }
    if (ids.length > 0) {
      setUserIds((prev) => [...prev, ...ids.filter((n) => !prev.includes(n))]);
      if (invalid.length === 0) setIdText("");
    }
  };

  const toggleUser = (id: number) =>
    setUserIds((prev) =>
      prev.includes(id) ? prev.filter((n) => n !== id) : [...prev, id],
    );

  // ── templates ───────────────────────────────────────────────────────────
  const applyTemplate = (id: string) => {
    const tpl = NOTIFICATION_TEMPLATES.find((t) => t.id === id);
    if (!tpl) return;
    setSelectedTemplate(id);
    setTitle(tpl.title);
    setBody(tpl.body);
  };

  // ── send ────────────────────────────────────────────────────────────────
  const runSend = async (requestBody: SendNotificationBody) => {
    if (!tokens?.accessToken) return;
    setSending(true);
    try {
      const res = await sendNotification(requestBody, tokens.accessToken);
      const serverNote =
        typeof res.detail === "string"
          ? res.detail
          : typeof res.message === "string"
            ? res.message
            : null;
      show(serverNote ?? `Notification sent to ${summary}`, "success");
      // Clear the content so it can't be resent by accident; keep recipients.
      setTitle("");
      setBody("");
      setSelectedTemplate(null);
      setPayloadText("");
      setShowAdvanced(false);
    } catch (err) {
      show(
        err instanceof NotificationsActionsApiError
          ? err.message
          : "Could not send the notification.",
        "error",
      );
    } finally {
      setSending(false);
    }
  };

  const handleSend = () => {
    if (sending) return;
    const built = buildSendBody(input);
    if (!built.ok) {
      show(built.error, "error");
      return;
    }
    const everyone = mode === "audience" && audiences.includes("all");
    const preview =
      built.body.body.length > 140
        ? `${built.body.body.slice(0, 140)}…`
        : built.body.body;

    Alert.alert(
      everyone ? "Send to ALL users?" : "Send notification?",
      `To: ${summary}\n${push ? "Delivered as a push notification" : "Push is off"}\n\n“${built.body.title}”\n${preview}`,
      [
        { text: "Cancel", style: "cancel" },
        {
          text: "Send",
          style: everyone ? "destructive" : "default",
          onPress: () => runSend(built.body),
        },
      ],
    );
  };

  return (
    <ScreenWrapper>
      <Stack.Screen options={{ title: "Send Notification" }} />
      <ScrollView
        contentContainerStyle={styles.content}
        showsVerticalScrollIndicator={false}
        keyboardShouldPersistTaps="handled"
      >
        {/* ── recipients ── */}
        <Text style={[styles.sectionLabel, { color: colors.onSurfaceVariant }]}>
          Send to
        </Text>
        <View
          style={[
            styles.segment,
            {
              backgroundColor: colors.surfaceContainer,
              borderColor: colors.borderSubtle,
            },
          ]}
        >
          {(["audience", "users"] as RecipientMode[]).map((m) => {
            const active = mode === m;
            return (
              <Pressable
                key={m}
                onPress={() => setMode(m)}
                style={[
                  styles.segmentItem,
                  active && { backgroundColor: colors.primaryContainer },
                ]}
              >
                <Text
                  style={[
                    styles.segmentText,
                    {
                      color: active
                        ? colors.onPrimaryContainer
                        : colors.onSurfaceVariant,
                    },
                  ]}
                >
                  {m === "audience" ? "Audience" : "Specific users"}
                </Text>
              </Pressable>
            );
          })}
        </View>

        {mode === "audience" ? (
          <>
            <View style={styles.chipGrid}>
              {AUDIENCE_ORDER.map((a) => {
                const active = audiences.includes(a);
                return (
                  <Pressable
                    key={a}
                    onPress={() =>
                      setAudiences((prev) => toggleAudience(prev, a))
                    }
                    style={[
                      styles.chip,
                      {
                        borderColor: colors.borderSubtle,
                        backgroundColor: colors.surfaceContainer,
                      },
                      active && {
                        backgroundColor: colors.primaryContainer,
                        borderColor: colors.primaryContainer,
                      },
                    ]}
                  >
                    <Ionicons
                      name={AUDIENCE_ICON[a]}
                      size={16}
                      color={
                        active
                          ? colors.onPrimaryContainer
                          : colors.onSurfaceVariant
                      }
                    />
                    <Text
                      style={[
                        styles.chipText,
                        {
                          color: active
                            ? colors.onPrimaryContainer
                            : colors.onSurfaceVariant,
                        },
                      ]}
                    >
                      {AUDIENCE_LABEL[a]}
                    </Text>
                  </Pressable>
                );
              })}
            </View>
            <Text style={[styles.helper, { color: colors.onSurfaceVariant }]}>
              {audiences.length === 0
                ? "Pick at least one audience."
                : audiences.includes("all")
                  ? "“All users” already includes every group, so it can’t be combined with others."
                  : "You can combine several groups."}
            </Text>
          </>
        ) : (
          <View style={styles.usersBlock}>
            <View style={styles.idRow}>
              <TextInput
                style={[
                  styles.input,
                  styles.idInput,
                  {
                    color: colors.onSurface,
                    backgroundColor: colors.surfaceContainer,
                    borderColor: idError ? colors.error : colors.borderSubtle,
                  },
                ]}
                placeholder="Add user IDs, e.g. 42 or 42, 57, 61"
                placeholderTextColor={colors.onSurfaceVariant + "80"}
                value={idText}
                onChangeText={(v) => {
                  setIdText(v);
                  setIdError(null);
                }}
                onSubmitEditing={addIds}
                keyboardType="numbers-and-punctuation"
                returnKeyType="done"
              />
              <Pressable
                onPress={addIds}
                style={[styles.addBtn, { borderColor: colors.borderSubtle }]}
              >
                <Text style={[styles.addBtnText, { color: colors.onSurface }]}>
                  Add
                </Text>
              </Pressable>
            </View>
            {!!idError && (
              <Text style={[styles.helper, { color: colors.error }]}>
                {idError}
              </Text>
            )}

            <Pressable
              onPress={() => setPickerOpen(true)}
              style={[styles.pickBtn, { borderColor: colors.borderSubtle }]}
            >
              <Ionicons
                name="people-outline"
                size={16}
                color={colors.primaryContainer}
              />
              <Text
                style={[styles.pickBtnText, { color: colors.primaryContainer }]}
              >
                Pick from users
              </Text>
            </Pressable>

            {userIds.length > 0 ? (
              <View style={styles.chipGrid}>
                {userIds.map((id) => (
                  <Pressable
                    key={id}
                    onPress={() => toggleUser(id)}
                    style={[
                      styles.idChip,
                      {
                        backgroundColor: colors.primaryContainer + "22",
                        borderColor: colors.primaryContainer + "66",
                      },
                    ]}
                  >
                    <Text
                      style={[
                        styles.idChipText,
                        { color: colors.primaryContainer },
                      ]}
                    >
                      #{id}
                    </Text>
                    <Ionicons
                      name="close"
                      size={14}
                      color={colors.primaryContainer}
                    />
                  </Pressable>
                ))}
              </View>
            ) : (
              <Text style={[styles.helper, { color: colors.onSurfaceVariant }]}>
                No users added yet.
              </Text>
            )}
          </View>
        )}

        {/* ── templates ── */}
        <Text
          style={[
            styles.sectionLabel,
            { color: colors.onSurfaceVariant, marginTop: Spacing.sm },
          ]}
        >
          Start from a template
        </Text>
        <ScrollView
          horizontal
          showsHorizontalScrollIndicator={false}
          contentContainerStyle={styles.templateRow}
        >
          {NOTIFICATION_TEMPLATES.map((tpl) => {
            const active = selectedTemplate === tpl.id;
            return (
              <Pressable
                key={tpl.id}
                onPress={() => applyTemplate(tpl.id)}
                style={[
                  styles.templateCard,
                  {
                    borderColor: colors.borderSubtle,
                    backgroundColor: colors.surfaceContainer,
                  },
                  active && { borderColor: colors.primaryContainer },
                ]}
              >
                <Text
                  style={[styles.templateLabel, { color: colors.onSurface }]}
                >
                  {tpl.label}
                </Text>
                <Text
                  style={[
                    styles.templatePreview,
                    { color: colors.onSurfaceVariant },
                  ]}
                  numberOfLines={2}
                >
                  {tpl.body}
                </Text>
              </Pressable>
            );
          })}
        </ScrollView>

        {/* ── content ── */}
        <Field label="Title" colors={colors}>
          <TextInput
            style={[
              styles.input,
              {
                color: colors.onSurface,
                backgroundColor: colors.surfaceContainer,
                borderColor: colors.borderSubtle,
              },
            ]}
            placeholder="Notification title"
            placeholderTextColor={colors.onSurfaceVariant + "80"}
            value={title}
            onChangeText={(v) => {
              setTitle(v);
              setSelectedTemplate(null);
            }}
          />
        </Field>

        <Field label="Message" colors={colors}>
          <TextInput
            style={[
              styles.input,
              styles.textArea,
              {
                color: colors.onSurface,
                backgroundColor: colors.surfaceContainer,
                borderColor: colors.borderSubtle,
              },
            ]}
            placeholder="Notification body"
            placeholderTextColor={colors.onSurfaceVariant + "80"}
            value={body}
            onChangeText={(v) => {
              setBody(v);
              setSelectedTemplate(null);
            }}
            multiline
            numberOfLines={3}
          />
        </Field>

        {/* ── delivery ── */}
        <View
          style={[
            styles.toggleRow,
            {
              backgroundColor: colors.surfaceContainer,
              borderColor: colors.borderSubtle,
            },
          ]}
        >
          <View style={styles.toggleText}>
            <Text style={[styles.toggleLabel, { color: colors.onSurface }]}>
              Send as push notification
            </Text>
            <Text style={[styles.helper, { color: colors.onSurfaceVariant }]}>
              {push
                ? "Delivered to users’ devices."
                : "Push is off — nothing is sent to devices."}
            </Text>
          </View>
          <Switch
            value={push}
            onValueChange={setPush}
            trackColor={{
              false: colors.surfaceContainerHigh,
              true: colors.primaryContainer,
            }}
            thumbColor={colors.surface}
          />
        </View>

        {/* ── advanced ── */}
        <Pressable
          onPress={() => setShowAdvanced((s) => !s)}
          style={styles.advancedHeader}
        >
          <Text
            style={[styles.sectionLabel, { color: colors.onSurfaceVariant }]}
          >
            Advanced · data payload
          </Text>
          <Ionicons
            name={showAdvanced ? "chevron-up" : "chevron-down"}
            size={16}
            color={colors.onSurfaceVariant}
          />
        </Pressable>
        {showAdvanced && (
          <View style={styles.field}>
            <TextInput
              style={[
                styles.input,
                styles.textArea,
                styles.mono,
                {
                  color: colors.onSurface,
                  backgroundColor: colors.surfaceContainer,
                  borderColor: payloadError
                    ? colors.error
                    : colors.borderSubtle,
                },
              ]}
              placeholder='Optional JSON object, e.g. {"screen":"orders"}'
              placeholderTextColor={colors.onSurfaceVariant + "80"}
              value={payloadText}
              onChangeText={setPayloadText}
              multiline
              autoCapitalize="none"
              autoCorrect={false}
            />
            <Text
              style={[
                styles.helper,
                {
                  color: payloadError ? colors.error : colors.onSurfaceVariant,
                },
              ]}
            >
              {payloadError ??
                "Sent as payload_json. Leave empty to send none."}
            </Text>
          </View>
        )}

        {/* ── send ── */}
        <Pressable
          onPress={handleSend}
          disabled={!canSend}
          style={[
            styles.submitBtn,
            {
              backgroundColor: colors.primaryContainer,
              opacity: canSend ? 1 : 0.5,
            },
          ]}
        >
          {sending ? (
            <ActivityIndicator size="small" color={colors.onPrimaryContainer} />
          ) : (
            <>
              <Ionicons
                name="send"
                size={16}
                color={colors.onPrimaryContainer}
              />
              <Text
                style={[
                  styles.submitBtnText,
                  { color: colors.onPrimaryContainer },
                ]}
                numberOfLines={1}
              >
                {summary ? `Send to ${summary}` : "Send"}
              </Text>
            </>
          )}
        </Pressable>
      </ScrollView>

      {pickerOpen && (
        <UserPickerModal
          selectedIds={userIds}
          onToggle={toggleUser}
          onClose={() => setPickerOpen(false)}
        />
      )}

      <Toast {...toastProps} />
    </ScreenWrapper>
  );
}

function Field({
  label,
  colors,
  children,
}: {
  label: string;
  colors: Colors;
  children: React.ReactNode;
}) {
  return (
    <View style={styles.field}>
      <Text style={[styles.sectionLabel, { color: colors.onSurfaceVariant }]}>
        {label}
      </Text>
      {children}
    </View>
  );
}

const styles = StyleSheet.create({
  content: {
    gap: Spacing.md,
    paddingBottom: Spacing.xl,
    paddingHorizontal: Spacing.gutter,
  },
  sectionLabel: {
    fontFamily: FontFamily.body,
    fontSize: 11,
    fontWeight: "700",
    textTransform: "uppercase",
    letterSpacing: 0.5,
  },
  helper: { fontFamily: FontFamily.body, fontSize: 11, lineHeight: 15 },

  segment: {
    flexDirection: "row",
    borderWidth: 1,
    borderRadius: Radius.full,
    padding: 3,
  },
  segmentItem: {
    flex: 1,
    alignItems: "center",
    paddingVertical: 8,
    borderRadius: Radius.full,
  },
  segmentText: { fontFamily: FontFamily.body, fontSize: 13, fontWeight: "700" },

  chipGrid: { flexDirection: "row", flexWrap: "wrap", gap: Spacing.sm },
  chip: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
    borderWidth: 1,
    borderRadius: Radius.full,
    paddingHorizontal: Spacing.sm,
    paddingVertical: 8,
  },
  chipText: { fontFamily: FontFamily.body, fontSize: 12, fontWeight: "600" },

  usersBlock: { gap: Spacing.sm },
  idRow: { flexDirection: "row", gap: Spacing.sm },
  idInput: { flex: 1 },
  addBtn: {
    borderWidth: 1,
    borderRadius: Radius.md,
    paddingHorizontal: Spacing.md,
    justifyContent: "center",
  },
  addBtnText: { fontFamily: FontFamily.body, fontSize: 13, fontWeight: "700" },
  pickBtn: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 6,
    borderWidth: 1,
    borderRadius: Radius.md,
    paddingVertical: Spacing.sm,
  },
  pickBtnText: { fontFamily: FontFamily.body, fontSize: 13, fontWeight: "700" },
  idChip: {
    flexDirection: "row",
    alignItems: "center",
    gap: 4,
    borderWidth: 1,
    borderRadius: Radius.full,
    paddingHorizontal: 10,
    paddingVertical: 5,
  },
  idChipText: { fontFamily: FontFamily.body, fontSize: 12, fontWeight: "700" },

  templateRow: { gap: Spacing.sm, paddingVertical: Spacing.xs },
  templateCard: {
    width: 160,
    borderWidth: 1,
    borderRadius: Radius.md,
    padding: Spacing.sm,
    gap: 4,
  },
  templateLabel: {
    fontFamily: FontFamily.heading,
    fontSize: 13,
    fontWeight: "700",
  },
  templatePreview: {
    fontFamily: FontFamily.body,
    fontSize: 11,
    lineHeight: 14,
  },

  field: { gap: Spacing.xs },
  input: {
    fontFamily: FontFamily.body,
    fontSize: 14,
    borderWidth: 1,
    borderRadius: Radius.md,
    paddingHorizontal: Spacing.sm,
    paddingVertical: Spacing.sm,
  },
  textArea: { minHeight: 80, textAlignVertical: "top" },
  mono: { fontFamily: FontFamily.mono, fontSize: 12 },

  toggleRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: Spacing.sm,
    borderWidth: 1,
    borderRadius: Radius.lg,
    padding: Spacing.md,
  },
  toggleText: { flex: 1, gap: 2 },
  toggleLabel: { fontFamily: FontFamily.body, fontSize: 14, fontWeight: "600" },

  advancedHeader: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
  },

  submitBtn: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 6,
    borderRadius: Radius.full,
    paddingVertical: Spacing.md,
    paddingHorizontal: Spacing.md,
    marginTop: Spacing.sm,
  },
  submitBtnText: {
    fontFamily: FontFamily.body,
    fontSize: 14,
    fontWeight: "700",
    flexShrink: 1,
  },
});
