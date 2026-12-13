/**
 * app/(tabs)/index.tsx
 *
 * Home screen. Layout order:
 *   Header (topbar + greeting) — bell icon opens /notifications
 *   TodayHero          — revenue + order completion (enhanced REST stats)
 *   OrderPipelinePanel — live WS `dashboard` snapshot as a proportional bar
 *   FleetPanel         — riders busy / available / offline (REST `realtime`)
 *   AttentionPanel     — withdrawals, driver reviews, referral payouts
 *   PlatformPanel      — users / drivers / restaurants
 *   Actions box        (Coupon Manager, Assign Spinwheel, Active Orders)
 *   LiveLogistics
 *   PanicProtocol
 *
 * Panel design + the revenue-split assumption: see
 * components/home/DashboardPanels.tsx.
 *
 * REST stats come from hooks/useDashboardStats (GET
 * /api/admin/dashboard/stats/ — polls every 30s while Home is focused;
 * pull-to-refresh also re-fetches). Any section the backend doesn't return
 * (`realtime`, `today` on an un-upgraded server) simply doesn't render.
 *
 * Notification toasts do NOT live in this file — NotificationToast is
 * mounted once at the app root (app/_layout.tsx).
 */

import { router } from "expo-router";
import {
  Pressable,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from "react-native";

import ScreenWrapper from "@/components/ScreenWrapper";
import { CouponWheelBanner } from "@/components/home/CouponWheelBanner";
import {
  AttentionPanel,
  FleetPanel,
  OrderPipelinePanel,
  PlatformPanel,
  TodayHero,
} from "@/components/home/DashboardPanels";
import { Header } from "@/components/home/Header";
import { LiveLogistics, LogisticsItem } from "@/components/home/LiveLogistics";
import { PanicProtocol } from "@/components/home/PanicProtocol";
import { FontFamily, Radius, Spacing } from "@/constants/theme";
import { useAdminOrdersWS } from "@/context/AdminOrdersWebSocketContext";
import { useTheme } from "@/context/ThemeContext";
import { useDashboardStats } from "@/hooks/useDashboardStats";

const LOGISTICS: LogisticsItem[] = [
  {
    id: "4402",
    type: "rider",
    name: "Rider ID #4402",
    subtitle: "Active Delivery • McDonald's",
    eta: "8m",
    stk: 120,
    leftBorder: "lava",
  },
  {
    id: "pasta",
    type: "store",
    name: "Store: Pasta Palace",
    subtitle: "Order Prep Overload",
    delay: "15m",
    stk: 85,
    leftBorder: "error",
  },
  {
    id: "sarah",
    type: "client",
    name: "Client: Sarah J.",
    subtitle: "Support Request Pending",
    leftBorder: "none",
  },
];

export default function HomeScreen() {
  const { colors } = useTheme();
  const { dashboard } = useAdminOrdersWS();
  const {
    stats,
    loading: statsLoading,
    refreshing,
    error: statsError,
    refresh,
  } = useDashboardStats();

  return (
    <ScreenWrapper noPadding>
      <Header
        adminName="Smith"
        avatarUri="https://lh3.googleusercontent.com/aida-public/AB6AXuClnpuEkERs3otQ5_fyuuajmhWVukNk_qf5tdVUzM4GwH9X8mXMnQ8Bxf2uX0ISNLp6uMdN7GX7jD_mTMPkF61a2KnsUps7qjJpCzsvFj9xCSAbOIgyb3-jPPfaZ-wuPbvVGB7JZt9Pws3F1d3epAjUUMmYE13YLBraJ35RM1Ptyumlf1EMXVZ9Z89si3LOOnwSKoMn_DuVCCGF6AzPpqqXo5EpUStiKOXh5EIsKtmZPFYMFkBcVsuFCALw4C1mNhJuZQUobrzKQATy"
        onNotificationPress={() => router.push("/notifications" as any)}
        onAvatarPress={() => router.push("/profile")}
      />

      <ScrollView
        style={styles.scroll}
        contentContainerStyle={styles.content}
        showsVerticalScrollIndicator={false}
        refreshControl={
          <RefreshControl refreshing={refreshing} onRefresh={refresh} />
        }
      >
        {!statsLoading && !stats && !!statsError ? (
          <View
            style={[
              styles.errorRow,
              {
                backgroundColor: colors.surfaceContainer,
                borderColor: colors.borderSubtle,
              },
            ]}
          >
            <Text
              style={[styles.errorText, { color: colors.onSurfaceVariant }]}
              numberOfLines={2}
            >
              Couldn't load dashboard stats. {statsError}
            </Text>
            <Pressable onPress={refresh} hitSlop={8}>
              <Text
                style={[styles.retryText, { color: colors.primaryContainer }]}
              >
                Retry
              </Text>
            </Pressable>
          </View>
        ) : (
          <TodayHero stats={stats} loading={statsLoading} />
        )}

        <View>
          <OrderPipelinePanel dashboard={dashboard} />
          <FleetPanel stats={stats} />
          <AttentionPanel stats={stats} />
          <PlatformPanel stats={stats} />
        </View>

        <CouponWheelBanner
          onCouponManager={() => router.push("/coupons")}
          onAssignSpinwheel={() => router.push("/spinwheel")}
          onActiveOrders={() => router.push("/orders/active")}
        />

        <LiveLogistics items={LOGISTICS} />

        <View style={styles.panicSection}>
          <PanicProtocol onActivate={() => console.log("panic")} />
        </View>

        <View style={{ height: Spacing.xl }} />
      </ScrollView>
    </ScreenWrapper>
  );
}

const styles = StyleSheet.create({
  scroll: {
    flex: 1,
  },
  content: {
    gap: Spacing.lg,
    paddingBottom: Spacing.md,
  },
  errorRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: Spacing.sm,
    marginHorizontal: Spacing.gutter,
    padding: Spacing.sm,
    borderRadius: Radius.md,
    borderWidth: 1,
  },
  errorText: {
    flex: 1,
    fontFamily: FontFamily.body,
    fontSize: 12,
    lineHeight: 16,
  },
  retryText: {
    fontFamily: FontFamily.body,
    fontSize: 13,
    fontWeight: "700",
  },
  panicSection: {
    marginTop: Spacing.lg,
  },
});
