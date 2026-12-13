import { FontFamily, Radius, Spacing } from "@/constants/theme";
import { useTheme } from "@/context/ThemeContext";
import { useSheetAnimation } from "@/hooks/useSheetAnimation";
import { Ionicons } from "@expo/vector-icons";
import {
  ActivityIndicator,
  Animated,
  Modal,
  Platform,
  Pressable,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from "react-native";

interface ResolveConfirmModalProps {
  visible: boolean;
  threadName: string;
  onConfirm: () => void;
  onCancel: () => void;
  variant?: "close" | "reopen";
  loading?: boolean;
  error?: string | null;
}

export function ResolveConfirmModal({
  visible,
  threadName,
  onConfirm,
  onCancel,
  variant = "close",
  loading = false,
  error = null,
}: ResolveConfirmModalProps) {
  const { colors, isDark } = useTheme();
  const { mounted, translateY, backdropOp } = useSheetAnimation(visible);
  const isReopen = variant === "reopen";
  const cardBg = isDark ? "#1b1b1e" : colors.surfaceContainerLow;

  // Tapping outside / Android back closes it — except mid-request.
  const dismiss = () => {
    if (!loading) onCancel();
  };

  return (
    <Modal
      transparent
      visible={mounted}
      animationType="none"
      onRequestClose={dismiss}
    >
      {/* visual dim layer (never touchable) + separate touch layer */}
      <Animated.View
        pointerEvents="none"
        style={[styles.backdrop, { opacity: backdropOp }]}
      />
      <Pressable style={StyleSheet.absoluteFill} onPress={dismiss} />

      <Animated.View
        pointerEvents={visible ? "auto" : "none"}
        style={[
          styles.sheet,
          {
            backgroundColor: cardBg,
            borderColor: isDark ? "rgba(255,255,255,0.08)" : colors.border,
            transform: [{ translateY }],
          },
        ]}
      >
        <View
          style={[styles.handle, { backgroundColor: colors.outlineVariant }]}
        />

        <View
          style={[
            styles.iconCircle,
            { backgroundColor: `${colors.primaryContainer}20` },
          ]}
        >
          <Ionicons
            name={isReopen ? "refresh-circle" : "checkmark-circle"}
            size={36}
            color={colors.primaryContainer}
          />
        </View>

        <Text style={[styles.title, { color: colors.onSurface }]}>
          {isReopen
            ? `Reopen ticket from ${threadName}?`
            : `Close Chat with ${threadName}?`}
        </Text>
        <Text style={[styles.subtitle, { color: colors.onSurfaceVariant }]}>
          {isReopen
            ? "The ticket goes back to open and the conversation can continue."
            : "Closing this chat confirms problem solved. You can reopen it later if needed."}
        </Text>

        {!!error && (
          <Text style={[styles.errorText, { color: colors.error }]}>
            {error}
          </Text>
        )}

        <View style={styles.actions}>
          <TouchableOpacity
            style={[
              styles.cancelBtn,
              { borderColor: colors.border, opacity: loading ? 0.5 : 1 },
            ]}
            onPress={onCancel}
            disabled={loading}
            activeOpacity={0.7}
          >
            <Text
              style={[styles.cancelText, { color: colors.onSurfaceVariant }]}
            >
              {isReopen ? "Cancel" : "Keep Open"}
            </Text>
          </TouchableOpacity>
          <TouchableOpacity
            style={[
              styles.confirmBtn,
              {
                backgroundColor: colors.primaryContainer,
                opacity: loading ? 0.7 : 1,
              },
            ]}
            onPress={onConfirm}
            disabled={loading}
            activeOpacity={0.85}
          >
            {loading ? (
              <ActivityIndicator
                size="small"
                color={colors.onPrimaryContainer}
              />
            ) : (
              <Ionicons
                name={isReopen ? "refresh" : "checkmark"}
                size={18}
                color={colors.onPrimaryContainer}
              />
            )}
            <Text
              style={[styles.confirmText, { color: colors.onPrimaryContainer }]}
            >
              {isReopen ? "Confirm Reopen" : "Confirm Resolved"}
            </Text>
          </TouchableOpacity>
        </View>
      </Animated.View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  backdrop: {
    ...StyleSheet.absoluteFill,
    backgroundColor: "rgba(0,0,0,0.60)",
  },
  sheet: {
    position: "absolute",
    bottom: 0,
    left: 0,
    right: 0,
    borderTopLeftRadius: 28,
    borderTopRightRadius: 28,
    borderWidth: 1,
    borderBottomWidth: 0,
    padding: Spacing.lg,
    paddingBottom: Platform.OS === "ios" ? 40 : Spacing.xl,
    gap: Spacing.md,
    alignItems: "center",
  },
  handle: { width: 40, height: 4, borderRadius: 2, marginBottom: Spacing.xs },
  iconCircle: {
    width: 72,
    height: 72,
    borderRadius: 36,
    justifyContent: "center",
    alignItems: "center",
    marginVertical: Spacing.sm,
  },
  title: {
    fontFamily: FontFamily.heading,
    fontSize: 20,
    fontWeight: "600",
    letterSpacing: -0.2,
    textAlign: "center",
  },
  subtitle: {
    fontFamily: FontFamily.body,
    fontSize: 14,
    lineHeight: 22,
    textAlign: "center",
    paddingHorizontal: Spacing.md,
  },
  errorText: {
    fontFamily: FontFamily.body,
    fontSize: 13,
    textAlign: "center",
    paddingHorizontal: Spacing.md,
  },
  actions: {
    flexDirection: "row",
    gap: Spacing.sm,
    width: "100%",
    marginTop: Spacing.xs,
  },
  cancelBtn: {
    flex: 1,
    height: 52,
    borderRadius: Radius.full,
    borderWidth: 1,
    justifyContent: "center",
    alignItems: "center",
  },
  cancelText: { fontFamily: FontFamily.body, fontSize: 15, fontWeight: "500" },
  confirmBtn: {
    flex: 1,
    height: 52,
    borderRadius: Radius.full,
    flexDirection: "row",
    justifyContent: "center",
    alignItems: "center",
    gap: 6,
  },
  confirmText: {
    fontFamily: FontFamily.heading,
    fontSize: 15,
    fontWeight: "700",
  },
});
