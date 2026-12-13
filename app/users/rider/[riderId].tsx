/**
 * app/users/rider/[riderId].tsx
 *
 * Rider profile viewer, backed by real Driver data from AppDataContext
 * (GET /api/admin/employees/drivers/). Fields not present on that endpoint
 * (earnings, wallet balance) render as "Not available yet" rather than
 * fabricated numbers.
 *
 * ── Account actions (REAL, wired) ──
 * `riderId` is the DRIVER PROFILE id. The user-account endpoints need the
 * USER id, which comes from `driver.user.id` on the same record:
 *   - Reset Password        → POST  /api/admin/users/{user.id}/reset-password/
 *   - Suspend / Reactivate  → PATCH /api/admin/users/{user.id}/status/
 * If a driver record has no `user.id`, both buttons are disabled.
 *
 * ⚠️ "Suspend Account" (user account, wired) is NOT the same as "Suspend"
 * (driver profile, still a stub — it would use the separate
 * POST /api/admin/employees/drivers/{driver_id}/status/ endpoint).
 *
 * AppDataContext's cached driver list isn't refetched after a status change,
 * so the "Account active" row merges utils/userStatusOverrides over it.
 *
 * Remaining actions are console.log stubs.
 */

import React, { useMemo, useState } from 'react';
import { ScrollView, View, Text, Pressable, StyleSheet } from 'react-native';
import { useLocalSearchParams, Stack } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';

import ScreenWrapper from '@/components/ScreenWrapper';
import { ResetPasswordModal, UserStatusModal } from '@/components/users/UserActionModals';
import { useTheme } from '@/context/ThemeContext';
import { useAppData } from '@/context/AppDataContext';
import { Spacing, Radius, FontFamily } from '@/constants/theme';
import { driverToRiderDisplay } from '@/utils/entityMappers';
import { setUserActiveOverride, useUserActiveOverrides } from '@/utils/userStatusOverrides';

export default function RiderProfileScreen() {
  const { riderId } = useLocalSearchParams<{ riderId: string }>();
  const { colors } = useTheme();
  const { data } = useAppData();
  const overrides = useUserActiveOverrides();
  const [resetVisible, setResetVisible] = useState(false);
  const [statusVisible, setStatusVisible] = useState(false);

  const { driver, rider } = useMemo(() => {
    const d = data?.drivers?.results.find((x) => String(x.id) === riderId) ?? null;
    return { driver: d, rider: d ? driverToRiderDisplay(d) : null };
  }, [data, riderId]);

  const accountUserId: number | null = driver?.user?.id ?? null;

  const runAction = (action: string) => {
    console.log(`👤🚴 [RiderProfile] ${action}`, riderId);
  };

  if (!rider) {
    return (
      <ScreenWrapper>
        <Stack.Screen options={{ title: 'Rider' }} />
        <View style={styles.notFound}>
          <Text style={{ color: colors.onSurfaceVariant }}>
            Rider not found — data may still be loading, or this driver isn't on the currently loaded page.
          </Text>
        </View>
      </ScreenWrapper>
    );
  }

  const overridden = accountUserId != null ? overrides.get(String(accountUserId)) : undefined;
  const isActive = overridden ?? rider.isActive;
  const accountLabel = rider.email || rider.phone || rider.name;
  const noAccount = accountUserId == null;

  return (
    <ScreenWrapper>
      <Stack.Screen options={{ title: rider.name }} />
      <ScrollView contentContainerStyle={styles.content} showsVerticalScrollIndicator={false}>
        <View style={[styles.card, { backgroundColor: colors.surfaceContainer, borderColor: colors.borderSubtle }]}>
          <View style={styles.rowBetween}>
            <Text style={[styles.name, { color: colors.onSurface }]}>{rider.name}</Text>
            <AvailabilityPill availability={rider.availability} />
          </View>
          <Text style={[styles.subtle, { color: colors.onSurfaceVariant }]}>
            ★ {rider.rating} · {rider.totalDeliveries} deliveries
          </Text>
        </View>

        <Section title="Earnings" colors={colors}>
          <InfoRow label="Total earnings" value={fmtMoneyOrNA(rider.earnings)} colors={colors} />
          <InfoRow label="Wallet balance" value={fmtMoneyOrNA(rider.walletBalance)} colors={colors} />
        </Section>

        <Section title="Vehicle" colors={colors}>
          <InfoRow label="Make" value={rider.vehicle.model} colors={colors} />
          <InfoRow label="Type" value={rider.vehicle.type} colors={colors} />
          <InfoRow label="Plate" value={rider.vehicle.plateNumber} colors={colors} />
        </Section>

        <Section title="Contact" colors={colors}>
          <InfoRow label="Email" value={rider.email} colors={colors} />
          <InfoRow label="Phone" value={rider.phone} colors={colors} />
        </Section>

        <Section title="Onboarding & Status" colors={colors}>
          <InfoRow label="Account active" value={isActive ? 'Yes' : 'No'} colors={colors} />
          <InfoRow label="Approved" value={rider.isApproved ? 'Yes' : 'No'} colors={colors} />
          <InfoRow label="Onboarding status" value={rider.onboardingStatus} colors={colors} />
          <InfoRow
            label="Documents"
            value={rider.documentsVerified ? 'Verified' : `${rider.pendingDocumentsCount} pending`}
            colors={colors}
          />
        </Section>

        <View style={styles.actionsGrid}>
          <ActionButton label="Approve" icon="checkmark-circle-outline" onPress={() => runAction('approve')} colors={colors} />
          <ActionButton label="Suspend" icon="pause-circle-outline" onPress={() => runAction('suspend')} colors={colors} accent="error" />
          <ActionButton label="Block" icon="close-circle-outline" onPress={() => runAction('block')} colors={colors} accent="error" />
          <ActionButton label="Verify Documents" icon="document-text-outline" onPress={() => runAction('verify_documents')} colors={colors} />
          <ActionButton label="Assign Delivery" icon="navigate-outline" onPress={() => runAction('assign_delivery')} colors={colors} accent="lava" />
          <ActionButton
            label="Reset Password"
            icon="key-outline"
            onPress={() => setResetVisible(true)}
            colors={colors}
            disabled={noAccount}
          />
          <ActionButton
            label={isActive ? 'Suspend Account' : 'Reactivate Account'}
            icon={isActive ? 'person-remove-outline' : 'play-circle-outline'}
            onPress={() => setStatusVisible(true)}
            colors={colors}
            accent={isActive ? 'error' : 'success'}
            disabled={noAccount}
          />
        </View>
        {noAccount && (
          <Text style={[styles.subtle, { color: colors.onSurfaceVariant }]}>
            Account actions are unavailable: this driver record has no linked user id.
          </Text>
        )}
      </ScrollView>

      {accountUserId != null && (
        <>
          <ResetPasswordModal
            visible={resetVisible}
            userId={accountUserId}
            userLabel={accountLabel}
            onClose={() => setResetVisible(false)}
          />
          <UserStatusModal
            visible={statusVisible}
            userId={accountUserId}
            userLabel={accountLabel}
            isActive={isActive}
            onClose={() => setStatusVisible(false)}
            onChanged={(next) => setUserActiveOverride(accountUserId, next)}
          />
        </>
      )}
    </ScreenWrapper>
  );
}

function fmtMoneyOrNA(amount: number | null) {
  return amount == null ? 'Not available yet' : `₦${amount.toLocaleString()}`;
}

function AvailabilityPill({ availability }: { availability: 'online' | 'offline' | 'busy' }) {
  const { colors } = useTheme();
  const map = {
    online: { bg: colors.success + '33', fg: colors.success, label: 'Online' },
    busy: { bg: colors.primaryContainer + '33', fg: colors.primaryContainer, label: 'Busy' },
    offline: { bg: colors.secondaryContainer, fg: colors.onSecondaryContainer, label: 'Offline' },
  }[availability];
  return (
    <View style={[styles.pill, { backgroundColor: map.bg }]}>
      <Text style={[styles.pillText, { color: map.fg }]}>{map.label}</Text>
    </View>
  );
}

function Section({ title, colors, children }: { title: string; colors: ReturnType<typeof useTheme>['colors']; children: React.ReactNode }) {
  return (
    <View style={[styles.card, { backgroundColor: colors.surfaceContainer, borderColor: colors.borderSubtle }]}>
      <Text style={[styles.sectionTitle, { color: colors.onSurfaceVariant }]}>{title}</Text>
      <View style={styles.sectionBody}>{children}</View>
    </View>
  );
}

function InfoRow({ label, value, colors }: { label: string; value: string; colors: ReturnType<typeof useTheme>['colors'] }) {
  return (
    <View style={styles.rowBetween}>
      <Text style={[styles.subtle, { color: colors.onSurfaceVariant }]}>{label}</Text>
      <Text style={[styles.infoValue, { color: colors.onSurface }]}>{value}</Text>
    </View>
  );
}

function ActionButton({
  label, icon, onPress, colors, accent, disabled,
}: {
  label: string;
  icon: keyof typeof Ionicons.glyphMap;
  onPress: () => void;
  colors: ReturnType<typeof useTheme>['colors'];
  accent?: 'error' | 'lava' | 'success';
  disabled?: boolean;
}) {
  const fg =
    accent === 'error' ? colors.error :
    accent === 'lava' ? colors.primaryContainer :
    accent === 'success' ? colors.success :
    colors.onSurface;
  return (
    <Pressable
      onPress={onPress}
      disabled={disabled}
      style={({ pressed }) => [
        styles.actionBtn,
        { backgroundColor: colors.surfaceContainer, borderColor: colors.borderSubtle, opacity: disabled ? 0.4 : pressed ? 0.8 : 1 },
      ]}
    >
      <Ionicons name={icon} size={18} color={fg} />
      <Text style={[styles.actionLabel, { color: fg }]}>{label}</Text>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  content: { gap: Spacing.md, paddingBottom: Spacing.xl, paddingHorizontal: Spacing.gutter },
  notFound: { flex: 1, alignItems: 'center', justifyContent: 'center', padding: Spacing.xl },
  card: { borderRadius: Radius.lg, borderWidth: 1, padding: Spacing.md, gap: Spacing.xs },
  rowBetween: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  name: { fontFamily: FontFamily.heading, fontSize: 18, fontWeight: '700' },
  subtle: { fontFamily: FontFamily.body, fontSize: 12 },
  sectionTitle: { fontFamily: FontFamily.body, fontSize: 11, fontWeight: '700', textTransform: 'uppercase', letterSpacing: 0.5 },
  sectionBody: { gap: Spacing.xs },
  infoValue: { fontFamily: FontFamily.body, fontSize: 13, fontWeight: '500' },
  pill: { paddingHorizontal: Spacing.sm, paddingVertical: 4, borderRadius: Radius.full },
  pillText: { fontFamily: FontFamily.body, fontSize: 11, fontWeight: '700' },
  actionsGrid: { flexDirection: 'row', flexWrap: 'wrap', gap: Spacing.sm },
  actionBtn: {
    flexBasis: '47%', flexDirection: 'row', alignItems: 'center', gap: 6,
    borderRadius: Radius.md, borderWidth: 1, padding: Spacing.sm,
  },
  actionLabel: { fontFamily: FontFamily.body, fontSize: 12, fontWeight: '600' },
});