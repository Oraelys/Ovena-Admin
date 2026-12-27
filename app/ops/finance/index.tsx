/**
 * app/ops/finance/index.tsx
 *
 * Finance screen. Two parts:
 *
 *  1. Read-only dashboard from GET /api/admin/finance/dashboard/ via
 *     hooks/useFinanceDashboard — revenue (today / week / month), payouts
 *     (pending / completed), platform earnings. Pull to refresh.
 *
 *  2. Payment gateways (Paystack + Korapay) — which gateway takes checkouts
 *     and sends payouts, each gateway's mode / capabilities / masked keys,
 *     the server's warnings, a routing switch (OWNER / ADMIN), and a bank-list
 *     sync. See components/finance/PaymentGatewaysSection.tsx.
 *
 *  3. Withdrawals — a link to app/ops/finance/withdrawals.tsx, the payout list
 *     with the gateway and transfer reference of every withdrawal.
 *
 *  4. Finance actions, all wired through services/actionsApi.ts:
 *       - Credit a customer's wallet   (POST users/{id}/credit-wallet/)
 *       - Look up + change a restaurant's commission rate
 *         (GET/POST employees/businesses/{id}/commission/)
 *
 * ⚠️ Every response shape here is UNVERIFIED (typed from the Swagger
 * report). The API files log the raw payloads — check Metro for
 * "[appDataApi] 💰" and "[ActionsApi]" lines and compare with
 * types/finance.ts.
 *
 * Role gating is enforced by the server. A 403 on the dashboard shows a
 * "your role can't view this" message; a 403 on an action shows the
 * backend's own message inline under that form.
 */

import React, { useCallback, useState } from 'react';
import { Ionicons } from '@expo/vector-icons';
import {
  ActivityIndicator,
  Alert,
  Pressable,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { Stack, router } from 'expo-router';

import { BusinessIdField, UserIdField } from '@/components/enforcement/pickers';
import { PaymentGatewaysSection } from '@/components/finance/PaymentGatewaysSection';
import ScreenWrapper from '@/components/ScreenWrapper';
import { Skeleton } from '@/components/Skeleton';
import { useTheme } from '@/context/ThemeContext';
import { useAuth } from '@/context/AuthContext';
import { Spacing, Radius, FontFamily } from '@/constants/theme';
import { useFinanceDashboard } from '@/hooks/useFinanceDashboard';
import { usePaymentGateways } from '@/hooks/usePaymentGateways';
import {
  creditUserWallet,
  fetchBusinessCommission,
  updateBusinessCommission,
  FinanceActionsApiError,
} from '@/services/actionsApi';
import {
  BusinessCommission,
  CreditWalletResponse,
  FinanceDashboard,
} from '@/types/finance';

type Colors = ReturnType<typeof useTheme>['colors'];

const LOG_TAG = '[FinanceScreen]';
const DECIMAL_2 = /^\d+(\.\d{1,2})?$/;

// ── helpers ─────────────────────────────────────────────────────────────────

function formatNgn(value: string | number | null | undefined): string {
  if (value === null || value === undefined || value === '') return '—';
  const n = Number(value);
  if (Number.isNaN(n)) return '—';
  const [whole, dec] = Math.abs(n).toFixed(2).split('.');
  return `${n < 0 ? '-' : ''}₦${whole.replace(/\B(?=(\d{3})+(?!\d))/g, ',')}.${dec}`;
}

function errorMessage(err: unknown, fallback: string): string {
  return err instanceof FinanceActionsApiError ? err.message : fallback;
}

// ── screen ──────────────────────────────────────────────────────────────────

export default function FinanceScreen() {
  const { colors } = useTheme();
  const { data, loading, refreshing, error, forbidden, refresh, reload } =
    useFinanceDashboard();
  const gateways = usePaymentGateways();

  return (
    <ScreenWrapper>
      <Stack.Screen options={{ title: 'Finance' }} />
      <ScrollView
        contentContainerStyle={styles.content}
        showsVerticalScrollIndicator={false}
        keyboardShouldPersistTaps="handled"
        refreshControl={
          <RefreshControl
            refreshing={refreshing || gateways.refreshing}
            onRefresh={() => {
              refresh();
              gateways.refresh();
            }}
          />
        }
      >
        {loading ? (
          <DashboardSkeleton />
        ) : forbidden ? (
          <Notice
            colors={colors}
            title="No access to finance data"
            body="Your admin role can't view the finance dashboard. Ask an owner or admin if you need access."
          />
        ) : error ? (
          <Notice
            colors={colors}
            title="Couldn't load finance data"
            body={error}
            actionLabel="Try again"
            onAction={() => reload()}
          />
        ) : data ? (
          <Dashboard data={data} colors={colors} />
        ) : null}

        <Text style={[styles.sectionTitle, { color: colors.onSurface }]}>Payment gateways</Text>
        <PaymentGatewaysSection state={gateways} />

        <Text style={[styles.sectionTitle, { color: colors.onSurface }]}>Withdrawals</Text>
        <Pressable
          onPress={() => router.push('/ops/finance/withdrawals' as any)}
          style={({ pressed }) => [
            styles.card,
            styles.linkCard,
            { backgroundColor: colors.surfaceContainer, borderColor: colors.borderSubtle, opacity: pressed ? 0.85 : 1 },
          ]}
        >
          <Ionicons name="wallet-outline" size={22} color={colors.onSurface} />
          <View style={{ flex: 1, gap: 2 }}>
            <Text style={[styles.cardTitle, { color: colors.onSurface }]}>All withdrawals</Text>
            <Text style={[styles.helper, { color: colors.onSurfaceVariant }]}>
              Every payout, with the gateway that sent it and its transfer reference.
            </Text>
          </View>
          <Ionicons name="chevron-forward" size={18} color={colors.onSurfaceVariant} />
        </Pressable>

        <Text style={[styles.sectionTitle, { color: colors.onSurface }]}>Actions</Text>
        <CreditWalletCard colors={colors} onSuccess={refresh} />
        <CommissionCard colors={colors} />
      </ScrollView>
    </ScreenWrapper>
  );
}

// ── dashboard ───────────────────────────────────────────────────────────────

function Dashboard({ data, colors }: { data: FinanceDashboard; colors: Colors }) {
  const { revenue, payouts, platform_earnings } = data;
  return (
    <>
      <Text style={[styles.sectionTitle, { color: colors.onSurface }]}>Revenue</Text>
      <StatCard label="Today" value={formatNgn(revenue.today_ngn)} colors={colors} large />
      <View style={styles.row}>
        <StatCard label="This week" value={formatNgn(revenue.weekly_ngn)} colors={colors} />
        <StatCard label="This month" value={formatNgn(revenue.monthly_ngn)} colors={colors} />
      </View>

      <Text style={[styles.sectionTitle, { color: colors.onSurface }]}>Payouts</Text>
      <View style={styles.row}>
        <StatCard
          label="Pending"
          value={formatNgn(payouts.pending_amount_ngn)}
          sub={`${payouts.pending_count} payout${payouts.pending_count === 1 ? '' : 's'}`}
          valueColor={payouts.pending_count > 0 ? colors.primaryContainer : undefined}
          colors={colors}
        />
        <StatCard
          label="Completed"
          value={formatNgn(payouts.completed_amount_ngn)}
          sub={`${payouts.completed_count} payout${payouts.completed_count === 1 ? '' : 's'}`}
          colors={colors}
        />
      </View>

      <Text style={[styles.sectionTitle, { color: colors.onSurface }]}>Platform earnings</Text>
      <StatCard
        label="Total platform credit"
        value={formatNgn(platform_earnings.total_platform_credit_ngn)}
        colors={colors}
        large
      />
    </>
  );
}

function StatCard({
  label,
  value,
  sub,
  valueColor,
  large,
  colors,
}: {
  label: string;
  value: string;
  sub?: string;
  valueColor?: string;
  large?: boolean;
  colors: Colors;
}) {
  return (
    <View
      style={[
        styles.card,
        !large && styles.cardHalf,
        { backgroundColor: colors.surfaceContainer, borderColor: colors.borderSubtle },
      ]}
    >
      <Text style={[styles.statLabel, { color: colors.onSurfaceVariant }]}>{label}</Text>
      <Text
        style={[
          large ? styles.statValueLarge : styles.statValue,
          { color: valueColor ?? colors.onSurface },
        ]}
        numberOfLines={1}
        adjustsFontSizeToFit
      >
        {value}
      </Text>
      {!!sub && <Text style={[styles.statSub, { color: colors.onSurfaceVariant }]}>{sub}</Text>}
    </View>
  );
}

function DashboardSkeleton() {
  return (
    <>
      <Skeleton width={90} height={16} />
      <Skeleton width="100%" height={84} borderRadius={Radius.lg} />
      <View style={styles.row}>
        <Skeleton width="48%" height={84} borderRadius={Radius.lg} />
        <Skeleton width="48%" height={84} borderRadius={Radius.lg} />
      </View>
      <Skeleton width={90} height={16} />
      <View style={styles.row}>
        <Skeleton width="48%" height={96} borderRadius={Radius.lg} />
        <Skeleton width="48%" height={96} borderRadius={Radius.lg} />
      </View>
    </>
  );
}

function Notice({
  colors,
  title,
  body,
  actionLabel,
  onAction,
}: {
  colors: Colors;
  title: string;
  body: string;
  actionLabel?: string;
  onAction?: () => void;
}) {
  return (
    <View style={[styles.card, { backgroundColor: colors.surfaceContainer, borderColor: colors.borderSubtle }]}>
      <Text style={[styles.cardTitle, { color: colors.onSurface }]}>{title}</Text>
      <Text style={[styles.helper, { color: colors.onSurfaceVariant }]}>{body}</Text>
      {!!actionLabel && !!onAction && (
        <Pressable onPress={onAction} style={[styles.secondaryBtn, { borderColor: colors.borderSubtle }]}>
          <Text style={[styles.secondaryBtnText, { color: colors.onSurface }]}>{actionLabel}</Text>
        </Pressable>
      )}
    </View>
  );
}

// ── action: credit customer wallet ──────────────────────────────────────────

function CreditWalletCard({ colors, onSuccess }: { colors: Colors; onSuccess: () => void }) {
  const { tokens } = useAuth();
  const [userId, setUserId] = useState('');
  const [amount, setAmount] = useState('');
  const [reason, setReason] = useState('');
  const [notes, setNotes] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);
  const [result, setResult] = useState<CreditWalletResponse | null>(null);

  const runCredit = useCallback(
    async (id: string, normalizedAmount: string) => {
      if (!tokens?.accessToken) return;
      setSubmitting(true);
      try {
        const res = await creditUserWallet(
          id,
          { amount_ngn: normalizedAmount, reason: reason.trim(), notes },
          tokens.accessToken,
        );
        setResult(res);
        setAmount('');
        setReason('');
        setNotes('');
        onSuccess(); // refresh dashboard numbers
      } catch (err) {
        console.error(`${LOG_TAG} ❌ credit wallet failed`, err);
        setFormError(errorMessage(err, 'Could not credit the wallet. Nothing was changed.'));
      } finally {
        setSubmitting(false);
      }
    },
    [tokens?.accessToken, reason, notes, onSuccess],
  );

  const handleSubmit = () => {
    setResult(null);
    setFormError(null);

    const id = userId.trim();
    if (!/^\d+$/.test(id)) return setFormError('Enter the numeric user ID.');
    if (!DECIMAL_2.test(amount.trim()) || Number(amount) <= 0) {
      return setFormError('Enter an amount greater than 0, with at most 2 decimal places.');
    }
    if (!reason.trim()) return setFormError('A reason is required.');

    const normalized = Number(amount).toFixed(2);

    // Money movement with no idempotency key in the spec → always confirm.
    Alert.alert(
      'Credit wallet?',
      `Add ${formatNgn(normalized)} to user #${id}'s wallet.\n\nReason: ${reason.trim()}`,
      [
        { text: 'Cancel', style: 'cancel' },
        { text: 'Credit wallet', onPress: () => runCredit(id, normalized) },
      ],
    );
  };

  return (
    <View style={[styles.card, { backgroundColor: colors.surfaceContainer, borderColor: colors.borderSubtle }]}>
      <Text style={[styles.cardTitle, { color: colors.onSurface }]}>Credit customer wallet</Text>
      <Text style={[styles.helper, { color: colors.onSurfaceVariant }]}>
        Adds money to a customer's wallet, e.g. an apology credit for a delayed order.
      </Text>

      <UserIdField label="User ID" value={userId} onChange={setUserId} />

      <LabeledInput label="Amount (₦)" colors={colors}>
        <TextInput
          style={inputStyle(colors)}
          placeholder="e.g. 2500.00"
          placeholderTextColor={colors.onSurfaceVariant + '80'}
          keyboardType="decimal-pad"
          value={amount}
          onChangeText={setAmount}
        />
      </LabeledInput>

      <LabeledInput label="Reason" colors={colors}>
        <TextInput
          style={inputStyle(colors)}
          placeholder="e.g. Apology credit for delayed order #891"
          placeholderTextColor={colors.onSurfaceVariant + '80'}
          value={reason}
          onChangeText={setReason}
        />
      </LabeledInput>

      <LabeledInput label="Notes (optional)" colors={colors}>
        <TextInput
          style={inputStyle(colors)}
          placeholder="e.g. Approved by Ops Lead"
          placeholderTextColor={colors.onSurfaceVariant + '80'}
          value={notes}
          onChangeText={setNotes}
        />
      </LabeledInput>

      {!!formError && <Text style={[styles.errorText, { color: colors.error }]}>{formError}</Text>}

      {!!result && (
        <View style={[styles.resultBox, { borderColor: colors.success }]}>
          <Text style={[styles.resultTitle, { color: colors.success }]}>{result.detail}</Text>
          <Text style={[styles.helper, { color: colors.onSurfaceVariant }]}>
            Credited {formatNgn(result.amount_ngn)} · new balance {formatNgn(result.balance_after_ngn)}
          </Text>
          <Text style={[styles.helper, { color: colors.onSurfaceVariant }]} selectable>
            Ledger entry {result.ledger_entry_id}
          </Text>
        </View>
      )}

      <PrimaryButton
        label="Credit wallet"
        loading={submitting}
        disabled={submitting}
        onPress={handleSubmit}
        colors={colors}
      />
    </View>
  );
}

// ── action: business commission ─────────────────────────────────────────────

function CommissionCard({ colors }: { colors: Colors }) {
  const { tokens } = useAuth();
  const [businessId, setBusinessId] = useState('');
  const [loaded, setLoaded] = useState<BusinessCommission | null>(null);
  const [rateInput, setRateInput] = useState('');
  const [lookingUp, setLookingUp] = useState(false);
  const [saving, setSaving] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);
  const [savedMsg, setSavedMsg] = useState<string | null>(null);

  const lookup = useCallback(
    async (id: string) => {
      if (!tokens?.accessToken) return;
      setLookingUp(true);
      try {
        const c = await fetchBusinessCommission(id, tokens.accessToken);
        setLoaded(c);
        setRateInput(String(c.commission_rate));
      } catch (err) {
        console.error(`${LOG_TAG} ❌ commission lookup failed`, err);
        setLoaded(null);
        setFormError(errorMessage(err, 'Could not load this business.'));
      } finally {
        setLookingUp(false);
      }
    },
    [tokens?.accessToken],
  );

  const handleLookup = () => {
    setFormError(null);
    setSavedMsg(null);
    const id = businessId.trim();
    if (!/^\d+$/.test(id)) return setFormError('Enter the numeric business ID.');
    lookup(id);
  };

  const handleSave = async () => {
    if (!loaded || !tokens?.accessToken) return;
    setFormError(null);
    setSavedMsg(null);

    const rate = rateInput.trim();
    if (!DECIMAL_2.test(rate) || Number(rate) > 100) {
      return setFormError('Enter a rate between 0 and 100, with at most 2 decimal places.');
    }

    setSaving(true);
    try {
      // Always saves against the business that was LOOKED UP (loaded.business_id),
      // never the raw text field — so editing the ID box can't redirect a save.
      const res = await updateBusinessCommission(
        loaded.business_id,
        Number(rate).toFixed(2),
        tokens.accessToken,
      );
      setSavedMsg(res.detail ?? null);
      await lookup(String(loaded.business_id)); // re-fetch so the UI shows server truth
    } catch (err) {
      console.error(`${LOG_TAG} ❌ commission update failed`, err);
      setFormError(errorMessage(err, 'Could not update the commission. Nothing was changed.'));
    } finally {
      setSaving(false);
    }
  };

  return (
    <View style={[styles.card, { backgroundColor: colors.surfaceContainer, borderColor: colors.borderSubtle }]}>
      <Text style={[styles.cardTitle, { color: colors.onSurface }]}>Restaurant commission</Text>
      <Text style={[styles.helper, { color: colors.onSurfaceVariant }]}>
        Look up a restaurant, then change the percentage the platform takes on its orders.
      </Text>

      <BusinessIdField
        label="Business ID"
        value={businessId}
        onChange={(v) => {
          setBusinessId(v);
          setLoaded(null); // stale lookup must not stay editable
          setSavedMsg(null);
        }}
        onPick={(id) => {
          // Picking from the list is an explicit choice — look it up straight away.
          setFormError(null);
          setSavedMsg(null);
          lookup(id);
        }}
      />
      <Pressable
        onPress={handleLookup}
        disabled={lookingUp}
        style={[
          styles.secondaryBtn,
          { borderColor: colors.borderSubtle, opacity: lookingUp ? 0.5 : 1, alignSelf: 'flex-start' },
        ]}
      >
        {lookingUp ? (
          <ActivityIndicator size="small" color={colors.onSurface} />
        ) : (
          <Text style={[styles.secondaryBtnText, { color: colors.onSurface }]}>Look up</Text>
        )}
      </Pressable>

      {!!loaded && (
        <>
          <View style={[styles.resultBox, { borderColor: colors.borderSubtle }]}>
            <Text style={[styles.resultTitle, { color: colors.onSurface }]}>{loaded.business_name}</Text>
            <Text style={[styles.helper, { color: colors.onSurfaceVariant }]}>
              Current rate {loaded.commission_rate}% · {loaded.is_custom ? 'custom rate' : 'platform default'}
            </Text>
          </View>

          <LabeledInput label="New commission rate (%)" colors={colors}>
            <TextInput
              style={inputStyle(colors)}
              placeholder="e.g. 12.50"
              placeholderTextColor={colors.onSurfaceVariant + '80'}
              keyboardType="decimal-pad"
              value={rateInput}
              onChangeText={setRateInput}
            />
          </LabeledInput>

          <PrimaryButton
            label="Save commission"
            loading={saving}
            disabled={saving}
            onPress={handleSave}
            colors={colors}
          />
        </>
      )}

      {!!formError && <Text style={[styles.errorText, { color: colors.error }]}>{formError}</Text>}
      {!!savedMsg && <Text style={[styles.resultTitle, { color: colors.success }]}>{savedMsg}</Text>}
    </View>
  );
}

// ── shared bits ─────────────────────────────────────────────────────────────

function LabeledInput({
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
      <Text style={[styles.fieldLabel, { color: colors.onSurfaceVariant }]}>{label}</Text>
      {children}
    </View>
  );
}

function PrimaryButton({
  label,
  loading,
  disabled,
  onPress,
  colors,
}: {
  label: string;
  loading: boolean;
  disabled: boolean;
  onPress: () => void;
  colors: Colors;
}) {
  return (
    <Pressable
      onPress={onPress}
      disabled={disabled}
      style={[styles.primaryBtn, { backgroundColor: colors.primaryContainer, opacity: disabled ? 0.6 : 1 }]}
    >
      {loading ? (
        <ActivityIndicator size="small" color={colors.onPrimaryContainer} />
      ) : (
        <Text style={[styles.primaryBtnText, { color: colors.onPrimaryContainer }]}>{label}</Text>
      )}
    </Pressable>
  );
}

const inputStyle = (colors: Colors) => [
  styles.input,
  { color: colors.onSurface, backgroundColor: colors.surface, borderColor: colors.borderSubtle },
];

const styles = StyleSheet.create({
  content: { gap: Spacing.md, paddingBottom: Spacing.xl, paddingHorizontal: Spacing.gutter },
  linkCard: { flexDirection: 'row', alignItems: 'center', gap: Spacing.md },
  sectionTitle: { fontFamily: FontFamily.heading, fontSize: 16, fontWeight: '700', marginTop: Spacing.sm },
  row: { flexDirection: 'row', justifyContent: 'space-between', gap: Spacing.sm },
  inlineRow: { flexDirection: 'row', alignItems: 'center', gap: Spacing.sm },

  card: { borderRadius: Radius.lg, borderWidth: 1, padding: Spacing.md, gap: Spacing.sm },
  cardHalf: { flex: 1 },
  cardTitle: { fontFamily: FontFamily.heading, fontSize: 15, fontWeight: '700' },
  helper: { fontFamily: FontFamily.body, fontSize: 12, lineHeight: 17 },

  statLabel: { fontFamily: FontFamily.body, fontSize: 12 },
  statValue: { fontFamily: FontFamily.heading, fontSize: 18, fontWeight: '700' },
  statValueLarge: { fontFamily: FontFamily.heading, fontSize: 26, fontWeight: '700', letterSpacing: -0.4 },
  statSub: { fontFamily: FontFamily.body, fontSize: 11 },

  field: { gap: Spacing.xs },
  fieldLabel: { fontFamily: FontFamily.body, fontSize: 12, fontWeight: '600' },
  input: {
    fontFamily: FontFamily.body,
    fontSize: 14,
    borderWidth: 1,
    borderRadius: Radius.md,
    paddingHorizontal: Spacing.sm,
    paddingVertical: Spacing.sm,
  },

  primaryBtn: { borderRadius: Radius.full, paddingVertical: Spacing.sm + 2, alignItems: 'center', marginTop: Spacing.xs },
  primaryBtnText: { fontFamily: FontFamily.body, fontSize: 14, fontWeight: '700' },
  secondaryBtn: {
    borderWidth: 1,
    borderRadius: Radius.md,
    paddingHorizontal: Spacing.md,
    paddingVertical: Spacing.sm,
    alignItems: 'center',
    justifyContent: 'center',
    alignSelf: 'flex-start',
  },
  secondaryBtnText: { fontFamily: FontFamily.body, fontSize: 13, fontWeight: '600' },

  errorText: { fontFamily: FontFamily.body, fontSize: 12, lineHeight: 17 },
  resultBox: { borderWidth: 1, borderRadius: Radius.md, padding: Spacing.sm, gap: 2 },
  resultTitle: { fontFamily: FontFamily.body, fontSize: 13, fontWeight: '700' },
});