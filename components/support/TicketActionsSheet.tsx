/**
 * components/support/TicketActionsSheet.tsx
 *
 * Bottom sheet opened by LONG-PRESSING a ticket tile.
 *   menu view   → Open chat · Assign to · Reopen · Close
 *   assign view → active admins (from /api/admin/users/), "MYSELF" pinned first
 *
 * - Slides up on open, slides down on dismiss (useSheetAnimation).
 * - Tap outside / Android back dismisses (blocked while an assignment is in flight).
 * - Admin list is prefetched the moment the sheet opens (and warmed by the
 *   Support screen), cached, and shown immediately with "myself" injected —
 *   skeletons only appear if there's nothing cached at all.
 * - Close / Reopen are not executed here: they call onRequestClose /
 *   onRequestReopen and the screen shows the single confirm modal.
 */

import { Ionicons } from "@expo/vector-icons";
import { useEffect, useMemo, useRef, useState } from "react";
import {
    ActivityIndicator,
    Animated,
    Modal,
    Platform,
    Pressable,
    ScrollView,
    StyleSheet,
    Text,
    View,
} from "react-native";

import { Skeleton } from "@/components/Skeleton";
import { FontFamily, Radius, Spacing } from "@/constants/theme";
import { useAuth } from "@/context/AuthContext";
import { useTheme } from "@/context/ThemeContext";
import { useSheetAnimation } from "@/hooks/useSheetAnimation";
import { assignTicket } from "@/services/actionsApi";
import {
    getCachedAdminAccounts,
    hydrateAdminAccountsFromDisk,
    loadAdminAccounts,
} from "@/services/appDataApi";
import { AdminAppUser, SupportTicket } from "@/types/appData";
import { normalizeRole, ROLE_LABEL } from "@/utils/roles";

const LOG_TAG = "[TicketActions]";

/** The backend rejects closing unassigned tickets. Flip to false to skip the guard. */
export const REQUIRE_ASSIGNMENT_BEFORE_CLOSE = true;
export const isClosedStatus = (s: string) => s === "closed" || s === "resolved";
export const needsAssignment = (t: SupportTicket) =>
  REQUIRE_ASSIGNMENT_BEFORE_CLOSE && !t.assigned_to;

type SheetView = "menu" | "assign";

interface Props {
  ticket: SupportTicket | null;
  visible: boolean;
  initialView?: SheetView;
  /** Show the "assign first" hint (set when the user tried to close an unassigned ticket). */
  hint?: boolean;
  onClose: () => void;
  onOpenChat: (ticket: SupportTicket) => void;
  onRequestClose: (ticket: SupportTicket) => void;
  onRequestReopen: (ticket: SupportTicket) => void;
  onAssigned: (
    ticketId: string,
    patch: Partial<SupportTicket>,
    label: string,
  ) => void;
}

const digits = (s?: string | null) => (s ?? "").replace(/\D/g, "");

export function TicketActionsSheet({
  ticket: ticketProp,
  visible,
  initialView = "menu",
  hint = false,
  onClose,
  onOpenChat,
  onRequestClose,
  onRequestReopen,
  onAssigned,
}: Props) {
  const { colors, isDark } = useTheme();
  const { tokens, user } = useAuth();
  const { mounted, translateY, backdropOp } = useSheetAnimation(visible);

  // Keep the last ticket around so content doesn't vanish mid exit-animation.
  const lastTicketRef = useRef<SupportTicket | null>(null);
  if (ticketProp) lastTicketRef.current = ticketProp;
  const ticket = ticketProp ?? lastTicketRef.current;

  const [view, setView] = useState<SheetView>("menu");
  const [assignHint, setAssignHint] = useState(false);
  const [admins, setAdmins] = useState<AdminAppUser[]>([]);
  const [adminsLoading, setAdminsLoading] = useState(false);
  const [adminsError, setAdminsError] = useState<string | null>(null);
  const [assigningId, setAssigningId] = useState<number | null>(null);

  // Reset whenever the sheet opens / switches ticket
  useEffect(() => {
    if (visible) {
      setView(initialView);
      setAssignHint(hint);
      setAdminsError(null);
    }
  }, [visible, ticket?.id, initialView, hint]);

  // Prefetch admins as soon as the sheet opens (not when "Assign to" is tapped):
  // cached → instant, disk → near-instant, network → refreshes behind them.
  useEffect(() => {
    if (!visible || !tokens?.accessToken) return;
    let cancelled = false;

    const cached = getCachedAdminAccounts();
    if (cached) {
      setAdmins(cached);
    } else {
      hydrateAdminAccountsFromDisk().then((d) => {
        if (!cancelled && d) setAdmins((prev) => (prev.length ? prev : d));
      });
    }

    setAdminsLoading(true);
    loadAdminAccounts(tokens.accessToken)
      .then((list) => {
        if (!cancelled) {
          setAdmins(list);
          setAdminsError(null);
        }
      })
      .catch((e) => {
        const msg = e instanceof Error ? e.message : "Failed to load admins";
        console.error(`${LOG_TAG} ❌ admins fetch:`, msg);
        if (!cancelled) setAdminsError(msg);
      })
      .finally(() => {
        if (!cancelled) setAdminsLoading(false);
      });

    return () => {
      cancelled = true;
    };
  }, [visible, tokens?.accessToken]);

  // ── "is this admin me?" — id OR email OR phone ─────────────────────────
  const isMe = (a: AdminAppUser) => {
    if (!user) return false;
    const sameId = !!user.id && String(user.id) === String(a.id);
    const sameEmail =
      !!user.email &&
      !!a.email &&
      user.email.toLowerCase() === a.email.toLowerCase();
    const samePhone =
      !!digits(user.phone) && digits(user.phone) === digits(a.phone_number);
    return sameId || sameEmail || samePhone;
  };

  // "myself" first; injected if missing, so it's available instantly
  const sortedAdmins = useMemo(() => {
    const list = [...admins];
    if (
      user &&
      Number.isFinite(Number(user.id)) &&
      Number(user.id) > 0 &&
      !list.some(isMe)
    ) {
      list.unshift({
        id: Number(user.id),
        email: user.email || null,
        phone_number: user.phone || null,
        is_active: true,
        is_staff: true,
        roles: ["appadmin"],
      });
    }
    return list.sort((a, b) => Number(isMe(b)) - Number(isMe(a)));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [admins, user]);

  if (!ticket || !mounted) return null;

  const closed = isClosedStatus(ticket.status);
  const assignee = ticket.assigned_identifier ?? null;
  const roleLabel = ROLE_LABEL[ticket.owner_role] ?? ticket.owner_role;
  const cardBg = isDark ? "#1b1b1e" : colors.surfaceContainerLow;

  // Tap outside / Android back / Dismiss — blocked while assigning
  const dismiss = () => {
    if (assigningId === null) onClose();
  };

  const handleClosePress = () => {
    if (needsAssignment(ticket)) {
      setAssignHint(true);
      setView("assign");
      return;
    }
    onRequestClose(ticket);
  };

  const handleAssign = async (a: AdminAppUser) => {
    if (!tokens?.accessToken) return;
    const label = a.email || a.phone_number || `Admin #${a.id}`;
    setAssigningId(a.id);
    setAdminsError(null);
    try {
      await assignTicket(
        ticket,
        { id: a.id, identifier: label },
        tokens.accessToken,
      );
      onAssigned(
        ticket.id,
        {
          assigned_to: a.id,
          assigned_identifier: label,
          ...(ticket.status === "open"
            ? { status: "in_progress" as const }
            : {}),
        },
        label,
      );
      if (assignHint) {
        setAssignHint(false);
        setView("menu");
      } else {
        onClose();
      }
    } catch (e) {
      const msg = e instanceof Error ? e.message : "Failed to assign ticket";
      console.error(`${LOG_TAG} ❌ assign:`, msg);
      setAdminsError(msg);
    } finally {
      setAssigningId(null);
    }
  };

  return (
    <Modal transparent visible animationType="none" onRequestClose={dismiss}>
      <View
        style={StyleSheet.absoluteFill}
        pointerEvents={visible ? "auto" : "none"}
      >
        {/* visual dim layer (never touchable) + separate touch layer */}
        <Animated.View
          pointerEvents="none"
          style={[styles.backdrop, { opacity: backdropOp }]}
        />
        <Pressable style={StyleSheet.absoluteFill} onPress={dismiss} />

        <Animated.View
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

          {/* Header */}
          <View style={styles.header}>
            {view === "assign" && (
              <Pressable
                onPress={() => {
                  setView("menu");
                  setAssignHint(false);
                }}
                hitSlop={10}
                style={styles.backBtn}
              >
                <Ionicons
                  name="arrow-back"
                  size={20}
                  color={colors.primaryContainer}
                />
              </Pressable>
            )}
            <View style={{ flex: 1 }}>
              <Text
                style={[styles.title, { color: colors.onSurface }]}
                numberOfLines={1}
              >
                {view === "assign" ? "Assign to" : ticket.subject}
              </Text>
              <Text
                style={[
                  styles.sub,
                  {
                    color:
                      assignHint && view === "assign"
                        ? colors.error
                        : colors.onSurfaceVariant,
                  },
                ]}
                numberOfLines={2}
              >
                {view === "assign"
                  ? assignHint
                    ? "Assign this ticket first — unassigned tickets can’t be closed."
                    : ticket.subject
                  : `${roleLabel} #${ticket.owner_id} · ${ticket.category}`}
              </Text>
            </View>
            {view === "menu" && (
              <StatusChip status={ticket.status} colors={colors} />
            )}
          </View>

          {view === "menu" ? (
            <View style={{ gap: Spacing.sm }}>
              <View
                style={[
                  styles.assigneeStrip,
                  {
                    backgroundColor: colors.surfaceContainer,
                    borderColor: colors.borderSubtle,
                  },
                ]}
              >
                <Ionicons
                  name={assignee ? "person-circle" : "person-circle-outline"}
                  size={18}
                  color={
                    assignee ? colors.primaryContainer : colors.onSurfaceVariant
                  }
                />
                <Text
                  style={[
                    styles.sub,
                    { color: colors.onSurfaceVariant, flex: 1 },
                  ]}
                  numberOfLines={1}
                >
                  {assignee
                    ? `Assigned to ${assignee}`
                    : "Not assigned to anyone"}
                </Text>
              </View>

              <ActionRow
                icon="chatbubbles-outline"
                title="Open chat"
                subtitle="View and reply to the conversation"
                onPress={() => {
                  onClose();
                  onOpenChat(ticket);
                }}
                colors={colors}
              />
              <ActionRow
                icon="person-add-outline"
                title="Assign to"
                subtitle={
                  assignee
                    ? "Reassign to another admin"
                    : "Pick an admin to handle this"
                }
                onPress={() => {
                  setAssignHint(false);
                  setView("assign");
                }}
                colors={colors}
                accent="lava"
                disabled={closed}
              />
              <ActionRow
                icon="refresh-circle-outline"
                title="Reopen"
                subtitle={
                  closed ? "Put this ticket back to open" : "Already open"
                }
                onPress={() => onRequestReopen(ticket)}
                colors={colors}
                disabled={!closed}
              />
              <ActionRow
                icon="checkmark-circle-outline"
                title="Close"
                subtitle={
                  closed ? "Already closed" : "Mark the problem as solved"
                }
                onPress={handleClosePress}
                colors={colors}
                accent="error"
                disabled={closed}
              />
            </View>
          ) : (
            <View>
              {!!adminsError && (
                <Text
                  style={[
                    styles.sub,
                    { color: colors.error, marginBottom: Spacing.xs },
                  ]}
                >
                  {adminsError}
                </Text>
              )}
              <ScrollView
                style={{ maxHeight: 340 }}
                showsVerticalScrollIndicator={false}
              >
                {sortedAdmins.map((a) => {
                  const me = isMe(a);
                  const current = ticket.assigned_to === a.id;
                  const label = a.email || a.phone_number || `Admin #${a.id}`;
                  const roles = a.roles
                    .map(
                      (r) =>
                        ROLE_LABEL[
                          normalizeRole(r) as keyof typeof ROLE_LABEL
                        ] ?? r,
                    )
                    .join(", ");
                  const assigning = assigningId === a.id;
                  return (
                    <Pressable
                      key={a.id}
                      disabled={assigningId !== null}
                      onPress={() => handleAssign(a)}
                      style={({ pressed }) => [
                        styles.adminRow,
                        {
                          borderColor: me
                            ? colors.primaryContainer + "66"
                            : colors.borderSubtle,
                          backgroundColor: me
                            ? colors.primaryContainer + "14"
                            : colors.surfaceContainer,
                          opacity:
                            assigningId !== null && !assigning
                              ? 0.5
                              : pressed
                                ? 0.85
                                : 1,
                        },
                      ]}
                    >
                      <View
                        style={[
                          styles.avatar,
                          { backgroundColor: colors.primaryContainer + "22" },
                        ]}
                      >
                        <Text
                          style={[
                            styles.avatarText,
                            { color: colors.primaryContainer },
                          ]}
                        >
                          {label.charAt(0).toUpperCase()}
                        </Text>
                      </View>
                      <View style={{ flex: 1 }}>
                        <View style={styles.nameRow}>
                          <Text
                            style={[
                              styles.rowTitle,
                              { color: colors.onSurface, flexShrink: 1 },
                            ]}
                            numberOfLines={1}
                          >
                            {label}
                          </Text>
                          {me && (
                            <View
                              style={[
                                styles.meBadge,
                                { backgroundColor: colors.primaryContainer },
                              ]}
                            >
                              <Text
                                style={[
                                  styles.meBadgeText,
                                  { color: colors.onPrimaryContainer },
                                ]}
                              >
                                MYSELF
                              </Text>
                            </View>
                          )}
                        </View>
                        <Text
                          style={[
                            styles.sub,
                            { color: colors.onSurfaceVariant },
                          ]}
                          numberOfLines={1}
                        >
                          {[roles, a.phone_number].filter(Boolean).join(" · ")}
                        </Text>
                      </View>
                      {assigning ? (
                        <ActivityIndicator
                          size="small"
                          color={colors.primaryContainer}
                        />
                      ) : (
                        current && (
                          <Ionicons
                            name="checkmark-circle"
                            size={20}
                            color={colors.success}
                          />
                        )
                      )}
                    </Pressable>
                  );
                })}

                {/* Skeletons only while nothing is cached yet */}
                {adminsLoading && admins.length === 0 && (
                  <View style={{ gap: Spacing.sm }}>
                    <Skeleton height={56} borderRadius={Radius.lg} />
                    <Skeleton height={56} borderRadius={Radius.lg} />
                  </View>
                )}

                {!adminsLoading &&
                  !adminsError &&
                  sortedAdmins.length === 0 && (
                    <Text
                      style={[styles.sub, { color: colors.onSurfaceVariant }]}
                    >
                      No admins found.
                    </Text>
                  )}
              </ScrollView>
            </View>
          )}

          <Pressable
            onPress={dismiss}
            style={styles.dismissBtn}
            disabled={assigningId !== null}
          >
            <Text
              style={[
                styles.sub,
                {
                  color: colors.onSurfaceVariant,
                  fontWeight: "600",
                  fontSize: 13,
                },
              ]}
            >
              Dismiss
            </Text>
          </Pressable>
        </Animated.View>
      </View>
    </Modal>
  );
}

function StatusChip({
  status,
  colors,
}: {
  status: string;
  colors: ReturnType<typeof useTheme>["colors"];
}) {
  const fg = isClosedStatus(status)
    ? colors.onSurfaceVariant
    : status === "in_progress"
      ? colors.primaryContainer
      : colors.success;
  return (
    <View style={[styles.chip, { backgroundColor: fg + "22" }]}>
      <Text style={[styles.chipText, { color: fg }]}>
        {status.replace("_", " ").toUpperCase()}
      </Text>
    </View>
  );
}

function ActionRow({
  icon,
  title,
  subtitle,
  onPress,
  colors,
  accent,
  disabled,
}: {
  icon: keyof typeof Ionicons.glyphMap;
  title: string;
  subtitle: string;
  onPress: () => void;
  colors: ReturnType<typeof useTheme>["colors"];
  accent?: "lava" | "error";
  disabled?: boolean;
}) {
  const fg =
    accent === "error"
      ? colors.error
      : accent === "lava"
        ? colors.primaryContainer
        : colors.onSurface;
  return (
    <Pressable
      disabled={disabled}
      onPress={onPress}
      style={({ pressed }) => [
        styles.actionRow,
        {
          backgroundColor: colors.surfaceContainer,
          borderColor: colors.borderSubtle,
          opacity: disabled ? 0.4 : pressed ? 0.85 : 1,
        },
      ]}
    >
      <View style={[styles.iconWrap, { backgroundColor: fg + "22" }]}>
        <Ionicons name={icon} size={20} color={fg} />
      </View>
      <View style={{ flex: 1 }}>
        <Text
          style={[
            styles.rowTitle,
            { color: disabled ? colors.onSurfaceVariant : colors.onSurface },
          ]}
        >
          {title}
        </Text>
        <Text
          style={[styles.sub, { color: colors.onSurfaceVariant }]}
          numberOfLines={1}
        >
          {subtitle}
        </Text>
      </View>
      {!disabled && (
        <Ionicons
          name="chevron-forward"
          size={18}
          color={colors.onSurfaceVariant}
        />
      )}
    </Pressable>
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
    paddingBottom: Platform.OS === "ios" ? 36 : Spacing.xl,
    gap: Spacing.md,
  },
  handle: { width: 40, height: 4, borderRadius: 2, alignSelf: "center" },
  header: { flexDirection: "row", alignItems: "center", gap: Spacing.sm },
  backBtn: {
    width: 32,
    height: 32,
    borderRadius: 16,
    alignItems: "center",
    justifyContent: "center",
  },
  title: {
    fontFamily: FontFamily.heading,
    fontSize: 18,
    fontWeight: "700",
    letterSpacing: -0.2,
  },
  sub: { fontFamily: FontFamily.body, fontSize: 12 },
  chip: {
    paddingHorizontal: Spacing.sm,
    paddingVertical: 4,
    borderRadius: Radius.full,
  },
  chipText: {
    fontFamily: FontFamily.mono,
    fontSize: 10,
    fontWeight: "700",
    letterSpacing: 0.6,
  },
  assigneeStrip: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
    borderWidth: 1,
    borderRadius: Radius.md,
    paddingHorizontal: Spacing.sm,
    paddingVertical: 8,
  },
  actionRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: Spacing.md,
    borderWidth: 1,
    borderRadius: Radius.lg,
    padding: Spacing.sm,
  },
  iconWrap: {
    width: 40,
    height: 40,
    borderRadius: Radius.md,
    alignItems: "center",
    justifyContent: "center",
  },
  rowTitle: { fontFamily: FontFamily.heading, fontSize: 15, fontWeight: "700" },
  adminRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: Spacing.sm,
    borderWidth: 1,
    borderRadius: Radius.lg,
    padding: Spacing.sm,
    marginBottom: Spacing.sm,
  },
  avatar: {
    width: 40,
    height: 40,
    borderRadius: 20,
    alignItems: "center",
    justifyContent: "center",
  },
  avatarText: {
    fontFamily: FontFamily.heading,
    fontSize: 16,
    fontWeight: "700",
  },
  nameRow: { flexDirection: "row", alignItems: "center", gap: 6 },
  meBadge: {
    paddingHorizontal: 6,
    paddingVertical: 2,
    borderRadius: Radius.full,
  },
  meBadgeText: {
    fontFamily: FontFamily.mono,
    fontSize: 9,
    fontWeight: "800",
    letterSpacing: 0.6,
  },
  dismissBtn: { alignItems: "center", paddingTop: Spacing.xs },
});
