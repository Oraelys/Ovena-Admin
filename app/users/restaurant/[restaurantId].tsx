/**
 * app/users/restaurant/[restaurantId].tsx
 *
 * Single business (restaurant) page — everything we know about one business
 * plus the actions that use the business endpoints. `restaurantId` is the
 * BUSINESS id (the route name predates the Businesses list; kept so any
 * existing links still work).
 *
 * Data: the business comes from the shared store in hooks/useBusinesses —
 * the same copy the Businesses list shows, so a change made here shows there
 * immediately. Commission is fetched separately (GET …/commission/).
 *
 * Sections:
 *   Overview / Contact   — straight from the list row
 *   Onboarding           — switch → confirm → PATCH …/businesses/{id}/
 *   Commission           — GET …/commission/; "Edit" opens a popup (POST)
 *   Status               — one button opening the popup (POST …/status/:
 *                          approve, suspend, activate, feature, unfeature,
 *                          hide, unhide). ⚠️ The API exposes no CURRENT
 *                          status, so the page can only show what you did
 *                          this session ("Last change").
 *   Business admin       — the admin's id / email / phone from the list row,
 *                          plus the live Account card (reset password /
 *                          account status) when the business has an admin.
 *
 * "Add Promotion" is still a console.log stub — no endpoint yet.
 */

import { Ionicons } from '@expo/vector-icons';
import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  Pressable,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Switch,
  Text,
  View,
} from 'react-native';
import { Stack, useLocalSearchParams } from 'expo-router';

import ScreenWrapper from '@/components/ScreenWrapper';
import { BusinessCommissionModal, BusinessStatusModal } from '@/components/businesses/BusinessModals';
import { AccountActionsCard } from '@/components/users/AccountActionsCard';
import { FontFamily, Radius, Spacing } from '@/constants/theme';
import { useAuth } from '@/context/AuthContext';
import { useTheme } from '@/context/ThemeContext';
import { useBusinesses } from '@/hooks/useBusinesses';
import {
  BusinessActionsApiError,
  FinanceActionsApiError,
  fetchBusinessCommission,
  setBusinessOnboarding,
} from '@/services/actionsApi';
import { BusinessStatusAction, BusinessStatusResponse } from '@/types/businessManagement';
import { BusinessCommission } from '@/types/finance';
import {
  branchesLabel,
  businessInitial,
  businessTypeLabel,
  formatCommission,
  formatDate,
  statusActionMeta,
} from '@/utils/businesses';
import { withAlpha } from '@/utils/format';

type Colors = ReturnType<typeof useTheme>['colors'];

export default function BusinessDetailScreen() {
  const { restaurantId } = useLocalSearchParams<{ restaurantId: string }>();
  const { colors } = useTheme();
  const { tokens } = useAuth();
  const token = tokens?.accessToken;

  const { businesses, loaded, loading, error, refresh, patchBusiness } = useBusinesses();
  const businessId = /^\d+$/.test(restaurantId ?? '') ? Number(restaurantId) : null;
  const business = useMemo(
    () => businesses.find((b) => b.id === businessId) ?? null,
    [businesses, businessId],
  );

  // ── commission (separate endpoint) ──────────────────────────────────────
  const [commission, setCommission] = useState<BusinessCommission | null>(null);
  const [commissionLoading, setCommissionLoading] = useState(false);
  const [commissionError, setCommissionError] = useState<string | null>(null);

  const loadCommission = useCallback(async () => {
    if (businessId === null || !token) return;
    setCommissionLoading(true);
    setCommissionError(null);
    try {
      setCommission(await fetchBusinessCommission(businessId, token));
    } catch (err) {
      setCommissionError(
        err instanceof FinanceActionsApiError ? err.message : 'Could not load the commission rate.',
      );
    } finally {
      setCommissionLoading(false);
    }
  }, [businessId, token]);

  useEffect(() => {
    loadCommission();
  }, [loadCommission]);

  // ── onboarding switch ───────────────────────────────────────────────────
  const [onboardingBusy, setOnboardingBusy] = useState(false);
  const [onboardingError, setOnboardingError] = useState<string | null>(null);

  const runOnboarding = async (next: boolean) => {
    if (!business || !token) return;
    setOnboardingBusy(true);
    setOnboardingError(null);
    try {
      const res = await setBusinessOnboarding(business.id, next, token);
      patchBusiness(business.id, {
        onboarding_complete: typeof res.onboarding_complete === 'boolean' ? res.onboarding_complete : next,
      });
    } catch (err) {
      setOnboardingError(
        err instanceof BusinessActionsApiError ? err.message : 'Could not change the onboarding status.',
      );
    } finally {
      setOnboardingBusy(false);
    }
  };

  const confirmOnboarding = (next: boolean) => {
    if (!business || onboardingBusy) return;
    Alert.alert(
      next ? 'Mark onboarding complete?' : 'Mark onboarding incomplete?',
      business.business_name,
      [
        { text: 'Cancel', style: 'cancel' },
        { text: 'Confirm', onPress: () => runOnboarding(next) },
      ],
    );
  };

  // ── status + commission popups ──────────────────────────────────────────
  const [statusVisible, setStatusVisible] = useState(false);
  const [commissionVisible, setCommissionVisible] = useState(false);
  const [lastChange, setLastChange] = useState<{ label: string; reason: string; at: string } | null>(null);

  const handleStatusApplied = (action: BusinessStatusAction, reason: string, res: BusinessStatusResponse) => {
    setLastChange({ label: statusActionMeta(action).label, reason, at: new Date().toISOString() });
    // The Swagger example showed the status response carrying onboarding_complete.
    if (business && typeof res.onboarding_complete === 'boolean') {
      patchBusiness(business.id, { onboarding_complete: res.onboarding_complete });
    }
  };

  // ── render ──────────────────────────────────────────────────────────────
  if (!business) {
    return (
      <ScreenWrapper>
        <Stack.Screen options={{ title: 'Business' }} />
        <View style={styles.centerState}>
          {loading || !loaded ? (
            <ActivityIndicator color={colors.primaryContainer} />
          ) : (
            <>
              <Text style={{ color: error ? colors.error : colors.onSurfaceVariant, textAlign: 'center' }}>
                {error ?? "Business not found — it may have been removed, or the list hasn't refreshed."}
              </Text>
              <Pressable onPress={refresh} style={[styles.retryBtn, { backgroundColor: colors.primaryContainer }]}>
                <Text style={{ color: colors.onPrimaryContainer, fontFamily: FontFamily.body, fontWeight: '700' }}>Reload</Text>
              </Pressable>
            </>
          )}
        </View>
      </ScreenWrapper>
    );
  }

  const accent = business.onboarding_complete ? colors.success : colors.primaryContainer;
  const admin = business.admin_user;

  return (
    <ScreenWrapper>
      <Stack.Screen options={{ title: business.business_name }} />
      <ScrollView
        contentContainerStyle={styles.content}
        showsVerticalScrollIndicator={false}
        refreshControl={
          <RefreshControl
            refreshing={loading && loaded}
            onRefresh={() => {
              refresh();
              loadCommission();
            }}
          />
        }
      >
        {/* ── header ── */}
        <View style={[styles.card, { backgroundColor: colors.surfaceContainer, borderColor: colors.borderSubtle }]}>
          <View style={styles.headerRow}>
            <View style={[styles.monogram, { backgroundColor: withAlpha(accent, '22') }]}>
              <Text style={[styles.monogramText, { color: accent }]}>{businessInitial(business)}</Text>
            </View>
            <View style={{ flex: 1, gap: 4 }}>
              <Text style={[styles.name, { color: colors.onSurface }]} numberOfLines={2}>{business.business_name}</Text>
              <View style={styles.pillRow}>
                <Pill label={business.onboarding_complete ? 'Onboarded' : 'Onboarding pending'} color={accent} />
                <Pill label={businessTypeLabel(business.business_type)} color={colors.onSurfaceVariant} />
              </View>
            </View>
          </View>
          <Text style={[styles.subtle, { color: colors.onSurfaceVariant }]}>Business ID {business.id}</Text>
        </View>

        <Section title="Overview" colors={colors}>
          <InfoRow label="Type" value={businessTypeLabel(business.business_type)} colors={colors} />
          <InfoRow label="Country" value={business.country || '—'} colors={colors} />
          <InfoRow label="Address" value={business.business_address || '—'} colors={colors} />
          <InfoRow label="Branches" value={branchesLabel(business.branches_count)} colors={colors} />
          <InfoRow label="Added" value={formatDate(business.created_at)} colors={colors} />
        </Section>

        <Section title="Contact" colors={colors}>
          <InfoRow label="Email" value={business.email || '—'} colors={colors} selectable />
          <InfoRow label="Phone" value={business.phone_number || '—'} colors={colors} selectable />
        </Section>

        {/* ── onboarding ── */}
        <Section title="Onboarding" colors={colors}>
          <View style={styles.switchRow}>
            <View style={{ flex: 1, gap: 2 }}>
              <Text style={[styles.switchLabel, { color: colors.onSurface }]}>Onboarding complete</Text>
              <Text style={[styles.subtle, { color: colors.onSurfaceVariant }]}>
                {business.onboarding_complete ? 'This business has finished onboarding.' : 'This business has not finished onboarding.'}
              </Text>
            </View>
            {onboardingBusy ? (
              <ActivityIndicator color={colors.primaryContainer} />
            ) : (
              <Switch
                value={business.onboarding_complete}
                onValueChange={confirmOnboarding}
                trackColor={{ false: colors.surfaceContainerHigh, true: colors.primaryContainer }}
                thumbColor={colors.surface}
              />
            )}
          </View>
          {!!onboardingError && <Text style={[styles.subtle, { color: colors.error }]}>{onboardingError}</Text>}
        </Section>

        {/* ── commission ── */}
        <Section title="Commission" colors={colors}>
          {commissionLoading && !commission ? (
            <ActivityIndicator color={colors.primaryContainer} style={{ alignSelf: 'flex-start' }} />
          ) : commissionError && !commission ? (
            <View style={{ gap: Spacing.xs }}>
              <Text style={[styles.subtle, { color: colors.error }]}>{commissionError}</Text>
              <Pressable onPress={loadCommission} hitSlop={8}>
                <Text style={[styles.link, { color: colors.primaryContainer }]}>Retry</Text>
              </Pressable>
            </View>
          ) : (
            <View style={styles.commissionRow}>
              <View style={{ gap: 2 }}>
                <Text style={[styles.commissionValue, { color: colors.onSurface }]}>
                  {formatCommission(commission?.commission_rate)}
                </Text>
                <Text style={[styles.subtle, { color: colors.onSurfaceVariant }]}>
                  {commission ? (commission.is_custom ? 'Custom rate for this business' : 'Platform default rate') : ''}
                </Text>
              </View>
              <Pressable
                onPress={() => setCommissionVisible(true)}
                style={[styles.outlineBtn, { borderColor: colors.borderSubtle }]}
              >
                <Ionicons name="pricetag-outline" size={16} color={colors.onSurface} />
                <Text style={[styles.outlineBtnText, { color: colors.onSurface }]}>Edit</Text>
              </Pressable>
            </View>
          )}
        </Section>

        {/* ── status ── */}
        <Section title="Business status" colors={colors}>
          <Text style={[styles.subtle, { color: colors.onSurfaceVariant }]}>
            Approve, suspend, activate, feature, unfeature, hide or unhide this business. The API doesn't report the current status, so only changes made now are shown.
          </Text>
          {!!lastChange && (
            <View style={[styles.lastChange, { backgroundColor: withAlpha(colors.primaryContainer, '14'), borderColor: withAlpha(colors.primaryContainer, '55') }]}>
              <Text style={[styles.lastChangeTitle, { color: colors.primaryContainer }]}>
                Last change: {lastChange.label}
              </Text>
              {!!lastChange.reason && (
                <Text style={[styles.subtle, { color: colors.onSurface }]} selectable>{lastChange.reason}</Text>
              )}
              <Text style={[styles.tiny, { color: colors.onSurfaceVariant }]}>
                This session · {new Date(lastChange.at).toLocaleTimeString()}
              </Text>
            </View>
          )}
          <Pressable
            onPress={() => setStatusVisible(true)}
            style={[styles.primaryBtn, { backgroundColor: colors.primaryContainer }]}
          >
            <Ionicons name="options-outline" size={18} color={colors.onPrimaryContainer} />
            <Text style={[styles.primaryBtnText, { color: colors.onPrimaryContainer }]}>Change status</Text>
          </Pressable>
        </Section>

        {/* ── business admin ── */}
        <Section title="Business admin" colors={colors}>
          {admin ? (
            <>
              <InfoRow label="User ID" value={String(admin.id)} colors={colors} />
              <InfoRow label="Email" value={admin.email ?? '—'} colors={colors} selectable />
              <InfoRow label="Phone" value={admin.phone_number ?? '—'} colors={colors} selectable />
            </>
          ) : (
            <Text style={[styles.subtle, { color: colors.onSurfaceVariant }]}>This business has no admin account yet.</Text>
          )}
        </Section>

        {admin && (
          <AccountActionsCard
            userId={admin.id}
            title="Business admin account"
            emptyMessage="This business has no admin account yet."
          />
        )}

        <Pressable
          onPress={() => console.log('🏪 [BusinessDetail] add_promotion', business.id)}
          style={({ pressed }) => [
            styles.stubBtn,
            { backgroundColor: colors.surfaceContainer, borderColor: colors.borderSubtle, opacity: pressed ? 0.8 : 1 },
          ]}
        >
          <Ionicons name="megaphone-outline" size={18} color={colors.primaryContainer} />
          <Text style={[styles.stubBtnText, { color: colors.primaryContainer }]}>Add Promotion</Text>
        </Pressable>
      </ScrollView>

      <BusinessStatusModal
        visible={statusVisible}
        businessId={business.id}
        businessName={business.business_name}
        onClose={() => setStatusVisible(false)}
        onApplied={handleStatusApplied}
      />
      <BusinessCommissionModal
        visible={commissionVisible}
        businessId={business.id}
        businessName={business.business_name}
        currentRate={commission?.commission_rate ?? null}
        onClose={() => setCommissionVisible(false)}
        onSaved={loadCommission}
      />
    </ScreenWrapper>
  );
}

// ════════════════════════════════════════════════════════════════════════════

function Section({ title, colors, children }: { title: string; colors: Colors; children: React.ReactNode }) {
  return (
    <View style={[styles.card, { backgroundColor: colors.surfaceContainer, borderColor: colors.borderSubtle }]}>
      <Text style={[styles.sectionTitle, { color: colors.onSurfaceVariant }]}>{title}</Text>
      <View style={styles.sectionBody}>{children}</View>
    </View>
  );
}

function InfoRow({ label, value, colors, selectable }: { label: string; value: string; colors: Colors; selectable?: boolean }) {
  return (
    <View style={styles.rowBetween}>
      <Text style={[styles.subtle, { color: colors.onSurfaceVariant }]}>{label}</Text>
      <Text style={[styles.infoValue, { color: colors.onSurface }]} selectable={selectable}>{value}</Text>
    </View>
  );
}

function Pill({ label, color }: { label: string; color: string }) {
  return (
    <View style={[styles.pill, { backgroundColor: withAlpha(color, '22') }]}>
      <Text style={[styles.pillText, { color }]}>{label}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  content: { gap: Spacing.md, paddingBottom: Spacing.xl, paddingHorizontal: Spacing.gutter },
  centerState: { flex: 1, alignItems: 'center', justifyContent: 'center', padding: Spacing.xl, gap: Spacing.md },
  retryBtn: { paddingHorizontal: Spacing.lg, paddingVertical: Spacing.sm, borderRadius: Radius.full },

  card: { borderRadius: Radius.lg, borderWidth: 1, padding: Spacing.md, gap: Spacing.xs },
  headerRow: { flexDirection: 'row', alignItems: 'center', gap: Spacing.sm },
  monogram: { width: 52, height: 52, borderRadius: Radius.md, alignItems: 'center', justifyContent: 'center' },
  monogramText: { fontFamily: FontFamily.heading, fontSize: 24, fontWeight: '700' },
  name: { fontFamily: FontFamily.heading, fontSize: 18, fontWeight: '700' },
  pillRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 6 },
  pill: { paddingHorizontal: Spacing.sm, paddingVertical: 3, borderRadius: Radius.full },
  pillText: { fontFamily: FontFamily.body, fontSize: 11, fontWeight: '700' },

  subtle: { fontFamily: FontFamily.body, fontSize: 12, lineHeight: 17 },
  tiny: { fontFamily: FontFamily.body, fontSize: 10 },
  link: { fontFamily: FontFamily.body, fontSize: 13, fontWeight: '700' },
  sectionTitle: { fontFamily: FontFamily.body, fontSize: 11, fontWeight: '700', textTransform: 'uppercase', letterSpacing: 0.5 },
  sectionBody: { gap: Spacing.xs },
  rowBetween: { flexDirection: 'row', alignItems: 'flex-start', justifyContent: 'space-between', gap: Spacing.md },
  infoValue: { fontFamily: FontFamily.body, fontSize: 13, fontWeight: '500', flexShrink: 1, textAlign: 'right' },

  switchRow: { flexDirection: 'row', alignItems: 'center', gap: Spacing.sm },
  switchLabel: { fontFamily: FontFamily.body, fontSize: 14, fontWeight: '700' },

  commissionRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: Spacing.sm },
  commissionValue: { fontFamily: FontFamily.heading, fontSize: 30, fontWeight: '700', letterSpacing: -0.8 },
  outlineBtn: { flexDirection: 'row', alignItems: 'center', gap: 6, borderWidth: 1, borderRadius: Radius.full, paddingHorizontal: Spacing.md, paddingVertical: 8 },
  outlineBtnText: { fontFamily: FontFamily.body, fontSize: 13, fontWeight: '600' },

  lastChange: { borderWidth: 1, borderRadius: Radius.md, padding: Spacing.sm, gap: 2 },
  lastChangeTitle: { fontFamily: FontFamily.body, fontSize: 12, fontWeight: '700' },
  primaryBtn: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8, borderRadius: Radius.full, paddingVertical: Spacing.sm + 2, marginTop: Spacing.xs },
  primaryBtnText: { fontFamily: FontFamily.body, fontSize: 14, fontWeight: '700' },

  stubBtn: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8, borderWidth: 1, borderRadius: Radius.md, padding: Spacing.sm },
  stubBtnText: { fontFamily: FontFamily.body, fontSize: 13, fontWeight: '600' },
});