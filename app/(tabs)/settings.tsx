/**
 * app/(tabs)/settings.tsx
 *
 * System Settings tab — wired to the real endpoints:
 *   GET   /api/admin/settings/   (via hooks/useAdminSettings)
 *   PATCH /api/admin/settings/   (updateAdminSettings, partial: only what changed)
 *
 * Sections:
 *   Fees & Commission — service fee %, delivery base fee ₦, restaurant
 *                       commission %, referral reward ₦
 *   Order Rules       — minimum order ₦, delivery radius km
 *   System Mode       — maintenance mode
 *
 * What changed from the mock version, and why:
 *   - Service fee is a PERCENTAGE only and delivery fee a ₦ amount only —
 *     the API has no fixed/percent type for either, so the % / ₦ toggle is gone.
 *   - "Referral %" is now "Referral reward" in ₦ — that's what the API holds.
 *   - Holiday mode removed: excluded from the API "per project specification".
 *   - Operating Hours removed: there's no endpoint for it, and controls that
 *     don't save are worse than none.
 *   - Maintenance mode is just the switch; the API has no message field.
 *
 * How editing works (logic in utils/settingsForm.ts): server values and the
 * admin's unsaved EDITS are kept apart, so a refresh (pull-to-refresh, or the
 * silent one when the tab regains focus) updates every field they haven't
 * touched without wiping what they've typed. Changed fields get a lava
 * outline; a bar appears at the bottom with Discard / Save. Saving validates,
 * then shows a confirm dialog listing each change (with an extra warning for
 * maintenance mode) before sending only the changed fields.
 *
 * ⚠️ Response shapes are UNVERIFIED (typed from the Swagger report). After a
 * save the page merges the `updated` echo and re-fetches to show server truth.
 * Role gating (PATCH: ADMIN, SUPERVISOR, OWNER, OPERATIONS) is enforced by
 * the server — a 403 appears in the save bar.
 */

import { Ionicons } from "@expo/vector-icons";
import React, { useCallback, useState } from "react";
import {
  ActivityIndicator,
  Alert,
  Pressable,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Switch,
  Text,
  TextInput,
  View,
} from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import ScreenWrapper from "@/components/ScreenWrapper";
import { FontFamily, Radius, Spacing } from "@/constants/theme";
import { useAuth } from "@/context/AuthContext";
import { useTheme } from "@/context/ThemeContext";
import { useAdminSettings } from "@/hooks/useAdminSettings";
import {
  SettingsActionsApiError,
  updateAdminSettings,
} from "@/services/actionsApi";
import {
  buildPatch,
  countChanges,
  describeChanges,
  Edits,
  FieldConfig,
  FIELDS,
  isEdited,
  isMaintenanceEdited,
  NumericKey,
  sanitizeNumberInput,
  serverText,
} from "@/utils/settingsForm";

type Colors = ReturnType<typeof useTheme>["colors"];

export default function SettingsScreen() {
  const { colors } = useTheme();
  const insets = useSafeAreaInsets();
  const { tokens } = useAuth();

  const {
    settings,
    loading,
    refreshing,
    error,
    retry,
    refreshManual,
    refreshSilent,
    applyUpdated,
  } = useAdminSettings();

  const [edits, setEdits] = useState<Edits>({});
  const [fieldErrors, setFieldErrors] = useState<
    Partial<Record<NumericKey, string>>
  >({});
  const [saving, setSaving] = useState(false);
  const [saveError, setSaveError] = useState<string | null>(null);
  const [savedFlash, setSavedFlash] = useState(false);

  const changeCount = settings ? countChanges(settings, edits) : 0;
  const dirty = changeCount > 0;

  const setNumeric = (key: NumericKey, text: string) => {
    setEdits((prev) => ({ ...prev, [key]: sanitizeNumberInput(text) }));
    setFieldErrors((prev) => {
      if (!prev[key]) return prev;
      const { [key]: _removed, ...rest } = prev;
      return rest;
    });
    setSaveError(null);
  };

  const setMaintenance = (value: boolean) => {
    setEdits((prev) => ({ ...prev, maintenance_mode: value }));
    setSaveError(null);
  };

  const discard = () => {
    setEdits({});
    setFieldErrors({});
    setSaveError(null);
  };

  const runSave = useCallback(
    async (patch: ReturnType<typeof buildPatch>["patch"]) => {
      if (!tokens?.accessToken) return;
      setSaving(true);
      setSaveError(null);
      try {
        const res = await updateAdminSettings(patch, tokens.accessToken);
        applyUpdated(res.updated); // correct immediately…
        setEdits({});
        setFieldErrors({});
        await refreshSilent(); // …then confirm against the server
        setSavedFlash(true);
        setTimeout(() => setSavedFlash(false), 2500);
      } catch (err) {
        setSaveError(
          err instanceof SettingsActionsApiError
            ? err.message
            : "Could not save the settings. Nothing was changed.",
        );
      } finally {
        setSaving(false);
      }
    },
    [tokens?.accessToken, applyUpdated, refreshSilent],
  );

  const handleSave = () => {
    if (!settings || saving) return;
    const { patch, errors } = buildPatch(settings, edits);

    if (Object.keys(errors).length > 0) {
      setFieldErrors(errors);
      setSaveError("Fix the highlighted fields before saving.");
      return;
    }
    if (Object.keys(patch).length === 0) return;

    const lines = describeChanges(settings, patch);
    const maintenanceOn = patch.maintenance_mode === true;
    const message =
      lines.join("\n") +
      (maintenanceOn
        ? "\n\n⚠️ Maintenance mode takes the platform offline for customers, riders and restaurants."
        : "");

    Alert.alert("Save these changes?", message, [
      { text: "Cancel", style: "cancel" },
      {
        text: maintenanceOn ? "Save and go offline" : "Save",
        style: maintenanceOn ? "destructive" : "default",
        onPress: () => runSave(patch),
      },
    ]);
  };

  const fieldProps = (cfg: FieldConfig) => {
    const edited = settings ? isEdited(settings, cfg, edits) : false;
    return {
      cfg,
      value: edits[cfg.key] ?? (settings ? serverText(settings, cfg.key) : ""),
      changed: edited,
      error: fieldErrors[cfg.key] ?? null,
      onChange: (t: string) => setNumeric(cfg.key, t),
      colors,
    };
  };

  const maintenanceValue =
    edits.maintenance_mode ?? settings?.maintenance_mode ?? false;

  return (
    <ScreenWrapper noPadding>
      <View
        style={[
          styles.topBar,
          {
            paddingTop: insets.top,
            backgroundColor: colors.surfaceContainerLowest,
            borderColor: colors.border,
          },
        ]}
      >
        <Text style={[styles.topBarTitle, { color: colors.primaryContainer }]}>
          Settings
        </Text>
      </View>

      <ScrollView
        style={styles.flex}
        contentContainerStyle={[styles.content, { paddingBottom: Spacing.xl }]}
        showsVerticalScrollIndicator={false}
        keyboardShouldPersistTaps="handled"
        refreshControl={
          <RefreshControl refreshing={refreshing} onRefresh={refreshManual} />
        }
      >
        {loading && !settings ? (
          <ActivityIndicator
            color={colors.primaryContainer}
            style={{ paddingVertical: Spacing.xl }}
          />
        ) : !settings ? (
          <View
            style={[
              styles.card,
              {
                backgroundColor: colors.surfaceContainer,
                borderColor: colors.borderSubtle,
              },
            ]}
          >
            <Text style={[styles.errorTitle, { color: colors.onSurface }]}>
              Couldn't load settings
            </Text>
            <Text style={[styles.helper, { color: colors.onSurfaceVariant }]}>
              {error ?? "Unknown error."}
            </Text>
            <Pressable
              onPress={retry}
              style={[styles.retryBtn, { borderColor: colors.borderSubtle }]}
            >
              <Text style={[styles.retryText, { color: colors.onSurface }]}>
                Try again
              </Text>
            </Pressable>
          </View>
        ) : (
          <>
            {/* ── Fees & Commission ── */}
            <SectionCard title="Fees & Commission" colors={colors}>
              {FIELDS.filter((f) => f.section === "fees").map((cfg) => (
                <NumberField key={cfg.key} {...fieldProps(cfg)} />
              ))}
            </SectionCard>

            {/* ── Order Rules ── */}
            <SectionCard title="Order Rules" colors={colors}>
              {FIELDS.filter((f) => f.section === "rules").map((cfg) => (
                <NumberField key={cfg.key} {...fieldProps(cfg)} />
              ))}
            </SectionCard>

            {/* ── System Mode ── */}
            <SectionCard title="System Mode" colors={colors}>
              <View
                style={[
                  styles.toggleRow,
                  isMaintenanceEdited(settings, edits) && {
                    borderColor: colors.primaryContainer,
                    borderWidth: 1,
                    borderRadius: Radius.md,
                    padding: Spacing.sm,
                  },
                ]}
              >
                <View style={styles.toggleText}>
                  <Text style={[styles.toggleLabel, { color: colors.error }]}>
                    Maintenance Mode
                  </Text>
                  <Text
                    style={[styles.helper, { color: colors.onSurfaceVariant }]}
                  >
                    Takes the entire platform offline for customers, riders, and
                    restaurants. Use with caution.
                  </Text>
                </View>
                <Switch
                  value={maintenanceValue}
                  onValueChange={setMaintenance}
                  disabled={saving}
                  trackColor={{
                    false: colors.surfaceContainerHigh,
                    true: colors.error,
                  }}
                  thumbColor={colors.surface}
                />
              </View>
              {maintenanceValue && (
                <View
                  style={[
                    styles.warningBanner,
                    { backgroundColor: colors.errorContainer },
                  ]}
                >
                  <Ionicons
                    name="warning-outline"
                    size={16}
                    color={colors.onErrorContainer}
                  />
                  <Text
                    style={[
                      styles.warningText,
                      { color: colors.onErrorContainer },
                    ]}
                  >
                    {settings.maintenance_mode
                      ? "Maintenance mode is ON — the platform is currently offline."
                      : "Saving this will block all order activity platform-wide."}
                  </Text>
                </View>
              )}
            </SectionCard>
          </>
        )}
      </ScrollView>

      {/* ── unsaved-changes bar ── */}
      {settings && (dirty || savedFlash || !!saveError) && (
        <View
          style={[
            styles.saveBar,
            {
              backgroundColor: colors.surfaceContainerLowest,
              borderTopColor: colors.borderSubtle,
            },
          ]}
        >
          {!!saveError && (
            <Text style={[styles.saveError, { color: colors.error }]}>
              {saveError}
            </Text>
          )}
          <View style={styles.saveBarRow}>
            <View style={{ flex: 1 }}>
              {savedFlash && !dirty ? (
                <Text style={[styles.savedText, { color: colors.success }]}>
                  Settings saved
                </Text>
              ) : (
                <Text style={[styles.changeCount, { color: colors.onSurface }]}>
                  {changeCount} unsaved{" "}
                  {changeCount === 1 ? "change" : "changes"}
                </Text>
              )}
            </View>
            {dirty && (
              <>
                <Pressable
                  onPress={discard}
                  disabled={saving}
                  style={[
                    styles.discardBtn,
                    {
                      borderColor: colors.borderSubtle,
                      opacity: saving ? 0.5 : 1,
                    },
                  ]}
                >
                  <Text
                    style={[styles.discardText, { color: colors.onSurface }]}
                  >
                    Discard
                  </Text>
                </Pressable>
                <Pressable
                  onPress={handleSave}
                  disabled={saving}
                  style={[
                    styles.saveBtn,
                    {
                      backgroundColor: colors.primaryContainer,
                      opacity: saving ? 0.7 : 1,
                    },
                  ]}
                >
                  {saving ? (
                    <ActivityIndicator
                      size="small"
                      color={colors.onPrimaryContainer}
                    />
                  ) : (
                    <>
                      <Ionicons
                        name="save-outline"
                        size={16}
                        color={colors.onPrimaryContainer}
                      />
                      <Text
                        style={[
                          styles.saveBtnText,
                          { color: colors.onPrimaryContainer },
                        ]}
                      >
                        Save
                      </Text>
                    </>
                  )}
                </Pressable>
              </>
            )}
          </View>
        </View>
      )}
    </ScreenWrapper>
  );
}

// ── Building blocks ─────────────────────────────────────────────────────

function SectionCard({
  title,
  colors,
  children,
}: {
  title: string;
  colors: Colors;
  children: React.ReactNode;
}) {
  return (
    <View
      style={[
        styles.card,
        {
          backgroundColor: colors.surfaceContainer,
          borderColor: colors.borderSubtle,
        },
      ]}
    >
      <Text style={[styles.sectionTitle, { color: colors.primaryContainer }]}>
        {title}
      </Text>
      <View style={styles.sectionBody}>{children}</View>
    </View>
  );
}

function NumberField({
  cfg,
  value,
  changed,
  error,
  onChange,
  colors,
}: {
  cfg: FieldConfig;
  value: string;
  changed: boolean;
  error: string | null;
  onChange: (text: string) => void;
  colors: Colors;
}) {
  const borderColor = error
    ? colors.error
    : changed
      ? colors.primaryContainer
      : colors.borderSubtle;
  return (
    <View style={styles.fieldGroup}>
      <View style={styles.fieldLabelRow}>
        <Text style={[styles.fieldLabel, { color: colors.onSurfaceVariant }]}>
          {cfg.label}
        </Text>
        {changed && !error && (
          <View
            style={[
              styles.changedDot,
              { backgroundColor: colors.primaryContainer },
            ]}
          />
        )}
      </View>
      <View
        style={[
          styles.affixInputWrap,
          { backgroundColor: colors.surfaceContainerHigh, borderColor },
        ]}
      >
        {!!cfg.prefix && (
          <Text style={[styles.affixText, { color: colors.onSurfaceVariant }]}>
            {cfg.prefix}
          </Text>
        )}
        <TextInput
          style={[styles.affixInput, { color: colors.onSurface }]}
          keyboardType="decimal-pad"
          value={value}
          onChangeText={onChange}
          selectTextOnFocus
        />
        {!!cfg.suffix && (
          <Text style={[styles.affixText, { color: colors.onSurfaceVariant }]}>
            {cfg.suffix}
          </Text>
        )}
      </View>
      {error ? (
        <Text style={[styles.helper, { color: colors.error }]}>{error}</Text>
      ) : cfg.hint ? (
        <Text style={[styles.helper, { color: colors.onSurfaceVariant }]}>
          {cfg.hint}
        </Text>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  topBar: {
    minHeight: 64,
    justifyContent: "flex-end",
    paddingHorizontal: Spacing.gutter,
    paddingBottom: Spacing.sm,
    borderBottomWidth: 1,
  },
  topBarTitle: {
    fontFamily: FontFamily.heading,
    fontSize: 24,
    fontWeight: "700",
    letterSpacing: -0.4,
  },
  content: { padding: Spacing.gutter, gap: Spacing.md },

  card: {
    borderRadius: Radius.lg,
    borderWidth: 1,
    padding: Spacing.md,
    gap: Spacing.sm,
  },
  sectionTitle: {
    fontFamily: FontFamily.body,
    fontSize: 12,
    fontWeight: "700",
    textTransform: "uppercase",
    letterSpacing: 0.5,
  },
  sectionBody: { gap: Spacing.md },

  fieldGroup: { gap: 6 },
  fieldLabelRow: { flexDirection: "row", alignItems: "center", gap: 6 },
  fieldLabel: { fontFamily: FontFamily.body, fontSize: 12, fontWeight: "600" },
  changedDot: { width: 6, height: 6, borderRadius: 3 },
  helper: { fontFamily: FontFamily.body, fontSize: 11, lineHeight: 15 },

  affixInputWrap: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
    borderWidth: 1,
    borderRadius: Radius.md,
    paddingHorizontal: Spacing.sm,
    height: 42,
  },
  affixText: { fontFamily: FontFamily.body, fontSize: 13, fontWeight: "600" },
  affixInput: {
    flex: 1,
    fontFamily: FontFamily.body,
    fontSize: 15,
    height: "100%",
  },

  toggleRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: Spacing.sm,
  },
  toggleText: { flex: 1, gap: 2 },
  toggleLabel: { fontFamily: FontFamily.body, fontSize: 14, fontWeight: "700" },
  warningBanner: {
    flexDirection: "row",
    alignItems: "flex-start",
    gap: 8,
    borderRadius: Radius.md,
    padding: Spacing.sm,
  },
  warningText: {
    flex: 1,
    fontFamily: FontFamily.body,
    fontSize: 11,
    lineHeight: 15,
  },

  errorTitle: {
    fontFamily: FontFamily.heading,
    fontSize: 15,
    fontWeight: "700",
  },
  retryBtn: {
    alignSelf: "flex-start",
    borderWidth: 1,
    borderRadius: Radius.md,
    paddingHorizontal: Spacing.md,
    paddingVertical: Spacing.sm,
  },
  retryText: { fontFamily: FontFamily.body, fontSize: 13, fontWeight: "600" },

  saveBar: {
    borderTopWidth: 1,
    paddingHorizontal: Spacing.gutter,
    paddingVertical: Spacing.sm,
    gap: 6,
  },
  saveError: { fontFamily: FontFamily.body, fontSize: 12, lineHeight: 16 },
  saveBarRow: { flexDirection: "row", alignItems: "center", gap: Spacing.sm },
  changeCount: { fontFamily: FontFamily.body, fontSize: 13, fontWeight: "700" },
  savedText: { fontFamily: FontFamily.body, fontSize: 13, fontWeight: "700" },
  discardBtn: {
    borderWidth: 1,
    borderRadius: Radius.full,
    paddingHorizontal: Spacing.md,
    paddingVertical: 8,
  },
  discardText: { fontFamily: FontFamily.body, fontSize: 13, fontWeight: "600" },
  saveBtn: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 6,
    borderRadius: Radius.full,
    paddingHorizontal: Spacing.md,
    paddingVertical: 9,
    minWidth: 84,
  },
  saveBtnText: { fontFamily: FontFamily.body, fontSize: 13, fontWeight: "700" },
});
