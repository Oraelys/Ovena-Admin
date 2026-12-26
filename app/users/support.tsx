/**
 * app/(tabs)/support.tsx
 *
 * Support Hub inbox — GET /api/admin/support/tickets/ via useSupportTickets,
 * Open/Closed tabs + owner-role chips.
 *
 * Tapping a tile opens TicketActionsSheet (open chat · assign · reopen ·
 * close). Swiping a tile is kept as the quick path: swipe on the Open tab
 * closes, swipe on the Closed tab reopens. BOTH paths (sheet and swipe) end
 * in the same ResolveConfirmModal, which stays open on failure and shows the
 * backend's message (e.g. "You are not authorized to close this ticket").
 *
 * Unassigned tickets can't be closed (backend rule) — the guard routes the
 * admin to the assign list first. Flip REQUIRE_ASSIGNMENT_BEFORE_CLOSE in
 * TicketActionsSheet.tsx to disable it.
 *
 * Row changes (status / assignee) are applied with the hook's patchTicket,
 * so the list updates immediately without a refetch.
 */

import ScreenWrapper from "@/components/ScreenWrapper";
import { InboxTile } from "@/components/support/InboxTile";
import { ResolveConfirmModal } from "@/components/support/ResolveConfirmModal";
import {
  TicketActionsSheet,
  isClosedStatus,
  needsAssignment,
} from "@/components/support/TicketActionsSheet";
import { Toast } from "@/components/support/Toast";
import { FontFamily, Radius, Spacing } from "@/constants/theme";
import { useAuth } from "@/context/AuthContext";
import { useTheme } from "@/context/ThemeContext";
import { OwnerRoleFilter, useSupportTickets } from "@/hooks/useSupportTickets";
import { closeTicket, reopenTicket } from "@/services/actionsApi";
import {
  hydrateAdminAccountsFromDisk,
  loadAdminAccounts,
} from "@/services/appDataApi";
import { SupportTicket } from "@/types/appData";
import { Ionicons } from "@expo/vector-icons";
import { router } from "expo-router";
import { useCallback, useEffect, useMemo, useState } from "react";
import {
  ActivityIndicator,
  FlatList,
  Pressable,
  StyleSheet,
  Text,
  TextInput,
  TouchableWithoutFeedback,
  View,
} from "react-native";
import { GestureHandlerRootView } from "react-native-gesture-handler";
import { useSafeAreaInsets } from "react-native-safe-area-context";

const FILTER_TABS: { key: OwnerRoleFilter; label: string }[] = [
  { key: "all", label: "All" },
  { key: "customer", label: "Customer" },
  { key: "driver", label: "Driver" },
  { key: "business_admin", label: "Business Admin" },
  { key: "business_staff", label: "Business Staff" },
];

type StatusTab = "open" | "closed";
type ConfirmKind = "close" | "reopen";

interface SheetState {
  ticketId: string;
  view: "menu" | "assign";
  hint: boolean;
}

export default function SupportScreen() {
  const { colors, isDark } = useTheme();
  const insets = useSafeAreaInsets();
  const { tokens } = useAuth();

  // Warm the admin list so the "Assign to" picker opens instantly.
  useEffect(() => {
    if (!tokens?.accessToken) return;
    hydrateAdminAccountsFromDisk().catch(() => {});
    loadAdminAccounts(tokens.accessToken).catch(() => {});
  }, [tokens]);

  // Search is SERVER-SIDE: the typed text goes to the tickets endpoint
  // (debounced inside the hook), so tickets on pages that were never loaded
  // are found too.
  const [searchQuery, setSearchQuery] = useState("");

  const {
    tickets,
    totalCount,
    ownerRoleFilter,
    setOwnerRoleFilter,
    loading,
    loadingMore,
    error,
    hasMore,
    loadMore,
    patchTicket,
    searchPending,
  } = useSupportTickets(searchQuery);

  const [statusTab, setStatusTab] = useState<StatusTab>("open");

  // Action sheet
  const [sheet, setSheet] = useState<SheetState | null>(null);
  const sheetTicket = useMemo(
    () =>
      sheet ? (tickets.find((t) => t.id === sheet.ticketId) ?? null) : null,
    [sheet, tickets],
  );

  // Confirm modal (shared by swipe + sheet). `pending` is kept after closing
  // so the modal's text doesn't flip while it animates out.
  const [pending, setPending] = useState<{
    ticket: SupportTicket;
    kind: ConfirmKind;
  } | null>(null);
  const [confirmOpen, setConfirmOpen] = useState(false);
  const [confirmLoading, setConfirmLoading] = useState(false);
  const [confirmError, setConfirmError] = useState<string | null>(null);

  // Toast
  const [showToast, setShowToast] = useState(false);
  const [toastMsg, setToastMsg] = useState("");
  const [toastVariant, setToastVariant] = useState<"success" | "error">(
    "success",
  );

  const runToast = (message: string, variant: "success" | "error") => {
    setToastMsg(message);
    setToastVariant(variant);
    setShowToast(true);
  };

  const ticketsForTab = useMemo(
    () =>
      tickets.filter((t) =>
        statusTab === "closed"
          ? isClosedStatus(t.status)
          : !isClosedStatus(t.status),
      ),
    [tickets, statusTab],
  );

  // The search itself already happened on the server — nothing more to
  // filter here (the open / closed tab above is the only client-side cut).
  const visibleTickets = ticketsForTab;

  const openCount = useMemo(
    () => tickets.filter((t) => !isClosedStatus(t.status)).length,
    [tickets],
  );
  const closedCount = useMemo(
    () => tickets.filter((t) => isClosedStatus(t.status)).length,
    [tickets],
  );

  // ── Confirm flow ───────────────────────────────────────────────────────
  const openConfirm = (ticket: SupportTicket, kind: ConfirmKind) => {
    setPending({ ticket, kind });
    setConfirmError(null);
    setConfirmOpen(true);
  };

  // Sheet → confirm: close the sheet first and wait for its dismissal, since
  // iOS can't present a second Modal while the first is still dismissing.
  const confirmAfterSheet = (ticket: SupportTicket, kind: ConfirmKind) => {
    setSheet(null);
    setTimeout(() => openConfirm(ticket, kind), 400);
  };

  const requestClose = (ticket: SupportTicket) => {
    if (isClosedStatus(ticket.status)) return;
    if (needsAssignment(ticket)) {
      runToast(
        "Assign this ticket first — unassigned tickets can’t be closed",
        "error",
      );
      setSheet({ ticketId: ticket.id, view: "assign", hint: true });
      return;
    }
    openConfirm(ticket, "close");
  };

  const requestReopen = (ticket: SupportTicket) => {
    if (!isClosedStatus(ticket.status)) return;
    openConfirm(ticket, "reopen");
  };

  const handleConfirm = async () => {
    if (!pending || !tokens?.accessToken) return;
    const { ticket, kind } = pending;
    setConfirmLoading(true);
    setConfirmError(null);
    try {
      if (kind === "close") {
        const res = await closeTicket(ticket, tokens.accessToken);
        patchTicket(ticket.id, {
          status: "closed",
          closed_at: res?.closed_at ?? new Date().toISOString(),
        });
        runToast(`Ticket ${ticket.id.slice(-6)} closed`, "success");
      } else {
        await reopenTicket(ticket, tokens.accessToken);
        patchTicket(ticket.id, { status: "open", closed_at: null });
        runToast(`Ticket ${ticket.id.slice(-6)} reopened`, "success");
      }
      setConfirmOpen(false);
    } catch (err) {
      setConfirmError(
        err instanceof Error ? err.message : `Failed to ${kind} ticket`,
      );
    } finally {
      setConfirmLoading(false);
    }
  };

  const cardBg = isDark ? "#1c1b20" : colors.surfaceContainerLow;
  const cardBorder = isDark ? "rgba(255,255,255,0.07)" : colors.border;
  const inputBg = isDark ? "#1c1b20" : colors.surfaceContainerLow;

  const renderFooter = useCallback(() => {
    if (!loadingMore) return null;
    return (
      <View style={styles.footerLoader}>
        <ActivityIndicator color={colors.primaryContainer} />
      </View>
    );
  }, [loadingMore, colors.primaryContainer]);

  return (
    <GestureHandlerRootView style={{ flex: 1 }}>
      <ScreenWrapper noPadding>
        <View
          style={[
            styles.topBar,
            {
              paddingTop: insets.top,
              backgroundColor: colors.surfaceContainerLowest,
              borderBottomColor: isDark ? "rgba(89,66,55,0.15)" : colors.border,
            },
          ]}
        >
          <Text
            style={[styles.topBarTitle, { color: colors.primaryContainer }]}
          >
            Support Hub
          </Text>
        </View>

        {/* ── Open / Closed tabs ── */}
        <View style={[styles.statusTabRow, { borderBottomColor: cardBorder }]}>
          <StatusTabButton
            label="Open"
            count={openCount}
            active={statusTab === "open"}
            onPress={() => setStatusTab("open")}
            colors={colors}
          />
          <StatusTabButton
            label="Closed"
            count={closedCount}
            active={statusTab === "closed"}
            onPress={() => setStatusTab("closed")}
            colors={colors}
          />
        </View>

        <FlatList
          data={visibleTickets}
          keyExtractor={(item) => item.id}
          style={styles.scroll}
          contentContainerStyle={[
            styles.content,
            { paddingBottom: insets.bottom + 88 },
          ]}
          showsVerticalScrollIndicator={false}
          keyboardShouldPersistTaps="handled"
          onEndReachedThreshold={0.4}
          onEndReached={() => {
            if (hasMore && !loadingMore) loadMore();
          }}
          ListHeaderComponent={
            <>
              <View
                style={[
                  styles.searchWrap,
                  { backgroundColor: inputBg, borderColor: cardBorder },
                ]}
              >
                <Ionicons
                  name="search-outline"
                  size={20}
                  color={colors.onSurfaceVariant}
                  style={styles.searchIcon}
                />
                <TextInput
                  style={[styles.searchInput, { color: colors.onSurface }]}
                  placeholder="Search by owner ID, email, or category..."
                  placeholderTextColor={colors.onSurfaceVariant + "80"}
                  value={searchQuery}
                  onChangeText={setSearchQuery}
                  selectionColor={colors.primaryContainer}
                  returnKeyType="search"
                />
                {searchQuery.length > 0 && (
                  <TouchableWithoutFeedback onPress={() => setSearchQuery("")}>
                    <Ionicons
                      name="close-circle"
                      size={18}
                      color={colors.onSurfaceVariant}
                      style={styles.clearIcon}
                    />
                  </TouchableWithoutFeedback>
                )}
              </View>

              <FlatList
                data={FILTER_TABS}
                keyExtractor={(t) => t.key}
                horizontal
                showsHorizontalScrollIndicator={false}
                contentContainerStyle={styles.tabBar}
                style={{ marginBottom: Spacing.md, flexGrow: 0 }}
                renderItem={({ item: tab }) => {
                  const active = ownerRoleFilter === tab.key;
                  return (
                    <TouchableWithoutFeedback
                      onPress={() => setOwnerRoleFilter(tab.key)}
                    >
                      <View
                        style={[
                          styles.tab,
                          { borderColor: cardBorder, backgroundColor: inputBg },
                          active && {
                            backgroundColor: colors.primaryContainer,
                          },
                        ]}
                      >
                        <Text
                          style={[
                            styles.tabText,
                            {
                              color: active
                                ? colors.onPrimaryContainer
                                : colors.onSurfaceVariant,
                            },
                          ]}
                        >
                          {tab.label}
                        </Text>
                      </View>
                    </TouchableWithoutFeedback>
                  );
                }}
              />

              {(loading || searchPending) && tickets.length === 0 && (
                <View style={styles.emptyState}>
                  <ActivityIndicator color={colors.primaryContainer} />
                </View>
              )}

              {!!error && (
                <Text style={{ color: colors.error, marginBottom: Spacing.md }}>
                  {error}
                </Text>
              )}
            </>
          }
          ListEmptyComponent={
            !loading && !searchPending ? (
              <View style={styles.emptyState}>
                <Ionicons
                  name="chatbubbles-outline"
                  size={48}
                  color={colors.outlineVariant}
                />
                <Text
                  style={[styles.emptyText, { color: colors.onSurfaceVariant }]}
                >
                  {statusTab === "closed"
                    ? "No closed tickets"
                    : "No open conversations found"}
                </Text>
              </View>
            ) : null
          }
          renderItem={({ item: ticket }) => (
            <InboxTile
              ticket={ticket}
              isResolved={isClosedStatus(ticket.status)}
              onPress={() =>
                router.push({
                  pathname: "/support/chat",
                  params: {
                    threadId: ticket.id,
                    ownerRole: ticket.owner_role,
                    ownerId: ticket.owner_id,
                    ownerEmail: ticket.owner_email ?? "",
                    category: ticket.category,
                    status: ticket.status,
                  },
                })
              }
              onLongPress={() =>
                setSheet({ ticketId: ticket.id, view: "menu", hint: false })
              }
              onSwipeResolve={
                statusTab === "closed" ? requestReopen : requestClose
              }
            />
          )}
          ListFooterComponent={
            <>
              {renderFooter()}
              <View style={styles.statsGrid}>
                <View
                  style={[
                    styles.statCard,
                    { backgroundColor: cardBg, borderColor: cardBorder },
                  ]}
                >
                  <Text
                    style={[
                      styles.statLabel,
                      { color: colors.onSurfaceVariant },
                    ]}
                  >
                    OPEN
                  </Text>
                  <Text style={[styles.statValue, { color: colors.primary }]}>
                    {openCount}
                  </Text>
                </View>
                <View
                  style={[
                    styles.statCard,
                    { backgroundColor: cardBg, borderColor: cardBorder },
                  ]}
                >
                  <Text
                    style={[
                      styles.statLabel,
                      { color: colors.onSurfaceVariant },
                    ]}
                  >
                    TOTAL LOADED
                  </Text>
                  <Text
                    style={[
                      styles.statValue,
                      { color: colors.secondary ?? colors.onSurface },
                    ]}
                  >
                    {totalCount}
                  </Text>
                </View>
              </View>
            </>
          }
        />

        <TicketActionsSheet
          ticket={sheetTicket}
          visible={!!sheet && !!sheetTicket}
          initialView={sheet?.view ?? "menu"}
          hint={sheet?.hint ?? false}
          onClose={() => setSheet(null)}
          onOpenChat={(t) =>
            router.push({
              pathname: "/support/chat",
              params: {
                threadId: t.id,
                ownerRole: t.owner_role,
                ownerId: t.owner_id,
                ownerEmail: t.owner_email ?? "",
                category: t.category,
                status: t.status,
              },
            })
          }
          onRequestClose={(t) => confirmAfterSheet(t, "close")}
          onRequestReopen={(t) => confirmAfterSheet(t, "reopen")}
          onAssigned={(id, patch, label) => {
            patchTicket(id, patch);
            runToast(`Assigned to ${label}`, "success");
          }}
        />

        <ResolveConfirmModal
          visible={confirmOpen}
          variant={pending?.kind ?? "close"}
          threadName={
            pending
              ? `${pending.ticket.owner_role} #${pending.ticket.owner_id}`
              : ""
          }
          loading={confirmLoading}
          error={confirmError}
          onConfirm={handleConfirm}
          onCancel={() => {
            if (!confirmLoading) setConfirmOpen(false);
          }}
        />

        <Toast
          visible={showToast}
          message={toastMsg}
          icon={
            toastVariant === "success" ? "checkmark-circle" : "alert-circle"
          }
          variant={toastVariant}
          onHide={() => setShowToast(false)}
        />
      </ScreenWrapper>
    </GestureHandlerRootView>
  );
}

function StatusTabButton({
  label,
  count,
  active,
  onPress,
  colors,
}: {
  label: string;
  count: number;
  active: boolean;
  onPress: () => void;
  colors: ReturnType<typeof useTheme>["colors"];
}) {
  return (
    <Pressable onPress={onPress} style={styles.statusTabBtn}>
      <Text
        style={[
          styles.statusTabLabel,
          { color: active ? colors.primaryContainer : colors.onSurfaceVariant },
        ]}
      >
        {label} ({count})
      </Text>
      {active && (
        <View
          style={[
            styles.statusTabUnderline,
            { backgroundColor: colors.primaryContainer },
          ]}
        />
      )}
    </Pressable>
  );
}

const styles = StyleSheet.create({
  topBar: {
    height: 64,
    justifyContent: "flex-end",
    paddingHorizontal: Spacing.gutter,
    paddingBottom: Spacing.sm,
    borderBottomWidth: 1,
    zIndex: 10,
  },
  topBarTitle: {
    fontFamily: FontFamily.heading,
    fontSize: 24,
    fontWeight: "700",
    letterSpacing: -0.4,
  },

  statusTabRow: {
    flexDirection: "row",
    paddingHorizontal: Spacing.gutter,
    borderBottomWidth: 1,
  },
  statusTabBtn: {
    paddingVertical: Spacing.sm,
    marginRight: Spacing.lg,
    alignItems: "center",
  },
  statusTabLabel: {
    fontFamily: FontFamily.body,
    fontSize: 14,
    fontWeight: "700",
  },
  statusTabUnderline: {
    height: 2,
    width: "100%",
    marginTop: 6,
    borderRadius: 1,
  },

  scroll: { flex: 1 },
  content: {
    paddingHorizontal: Spacing.gutter,
    paddingTop: Spacing.gutter,
    gap: Spacing.md,
  },
  searchWrap: {
    flexDirection: "row",
    alignItems: "center",
    borderRadius: Radius.xl,
    borderWidth: 1,
    paddingHorizontal: Spacing.md,
    height: 52,
    marginBottom: Spacing.md,
  },
  searchIcon: { marginRight: Spacing.sm },
  searchInput: {
    flex: 1,
    fontFamily: FontFamily.body,
    fontSize: 14,
    height: "100%",
  },
  clearIcon: { padding: 4 },
  tabBar: { gap: 8, paddingRight: Spacing.gutter },
  tab: {
    paddingVertical: 8,
    paddingHorizontal: 14,
    borderRadius: 16,
    borderWidth: 1,
    alignItems: "center",
    justifyContent: "center",
  },
  tabText: {
    fontFamily: FontFamily.mono,
    fontSize: 12,
    fontWeight: "500",
    letterSpacing: 0.3,
  },
  emptyState: {
    alignItems: "center",
    justifyContent: "center",
    paddingVertical: 48,
    gap: Spacing.md,
  },
  emptyText: { fontFamily: FontFamily.body, fontSize: 14 },
  footerLoader: { paddingVertical: Spacing.md },
  statsGrid: { flexDirection: "row", gap: Spacing.md, marginTop: Spacing.sm },
  statCard: {
    flex: 1,
    borderRadius: 32,
    borderWidth: 1,
    padding: Spacing.lg,
    gap: Spacing.xs,
  },
  statLabel: {
    fontFamily: FontFamily.mono,
    fontSize: 10,
    fontWeight: "500",
    letterSpacing: 1,
    textTransform: "uppercase",
  },
  statValue: {
    fontFamily: FontFamily.heading,
    fontSize: 32,
    fontWeight: "700",
    lineHeight: 40,
    letterSpacing: -1.5,
  },
});
