/**
 * components/finance/PaymentGatewaysSection.tsx
 *
 * Finance → "Payment gateways" (Paystack + Korapay).
 *
 *   - Warnings from the server (e.g. checkout and payouts running in
 *     different modes) are shown first, in red.
 *   - ACTIVE ROUTING: which gateway takes new checkouts, which sends
 *     payouts, and which runs subscriptions (read-only — the backend can't
 *     switch that one). For OWNER / ADMIN, two selectors switch checkout and
 *     payout independently. Only gateways that are CONFIGURED and support
 *     that capability can be chosen. Applying is two steps — the confirm
 *     spells out what changes and warns when the target runs in TEST mode or
 *     when checkout and payouts would end up in different modes — because it
 *     redirects real money immediately.
 *   - One card per gateway: live / test mode, configured or not, what it can
 *     do (checkout, payouts, subscriptions, saved cards), key modes with the
 *     server-masked previews, mode mismatches, and the webhook / callback URLs.
 *   - BANK LIST: runs GET /api/admin/banks/sync/ (Paystack's banks, plus
 *     Korapay's codes where they differ).
 *
 * Data and refresh live in usePaymentGateways (owned by the Finance screen so
 * pull-to-refresh reloads this too). The routing PATCH response's `config` is
 * shown as the new config when it has gateways, otherwise the config is
 * re-fetched.
 */

import { Ionicons } from '@expo/vector-icons';
import React, { useMemo, useState } from 'react';
import { ActivityIndicator, Pressable, StyleSheet, Text, View } from 'react-native';

import { ConfirmBar, PrimaryButton, SecondaryButton } from '@/components/enforcement/ui';
import { Skeleton } from '@/components/Skeleton';
import { FontFamily, Radius, Spacing } from '@/constants/theme';
import { useAuth } from '@/context/AuthContext';
import { useTheme } from '@/context/ThemeContext';
import { useEnforcementAction } from '@/hooks/useEnforcementAction';
import { PaymentGatewaysState } from '@/hooks/usePaymentGateways';
import { syncBanks, updatePaymentRouting } from '@/services/actionsApi';
import { PaymentGateway, PaymentGatewayConfig, UpdateRoutingPayload } from '@/types/finance';
import { canChangePaymentRouting, providerLabel } from '@/utils/payments';
import { withAlpha } from '@/utils/format';

type Colors = ReturnType<typeof useTheme>['colors'];

const CAPABILITIES: { key: keyof PaymentGateway['capabilities']; label: string }[] = [
  { key: 'checkout', label: 'Checkout' },
  { key: 'payouts', label: 'Payouts' },
  { key: 'subscriptions', label: 'Subscriptions' },
  { key: 'saved_cards', label: 'Saved cards' },
];

const hasGateways = (c: Partial<PaymentGatewayConfig> | undefined): c is PaymentGatewayConfig =>
  !!c && !!c.active_routing && !!c.gateways && Object.keys(c.gateways).length > 0;

// ════════════════════════════════════════════════════════════════════════════

export function PaymentGatewaysSection({ state }: { state: PaymentGatewaysState }) {
  const { colors } = useTheme();
  const { config, loading, error, forbidden, reload } = state;

  if (loading && !config) return <GatewaySkeleton colors={colors} />;

  if (forbidden) {
    return (
      <Card colors={colors}>
        <Text style={[styles.cardTitle, { color: colors.onSurface }]}>No access to payment gateways</Text>
        <Text style={[styles.helper, { color: colors.onSurfaceVariant }]}>
          Only owners, admins, supervisors and operations staff can view gateway settings.
        </Text>
      </Card>
    );
  }

  if (error && !config) {
    return (
      <Card colors={colors}>
        <Text style={[styles.cardTitle, { color: colors.onSurface }]}>Couldn&apos;t load payment gateways</Text>
        <Text style={[styles.helper, { color: colors.onSurfaceVariant }]}>{error}</Text>
        <View style={{ flexDirection: 'row' }}>
          <SecondaryButton label="Try again" onPress={() => reload()} />
        </View>
      </Card>
    );
  }

  if (!config) return null;

  return (
    <View style={{ gap: Spacing.md }}>
      {config.warnings?.length > 0 && <Warnings warnings={config.warnings} colors={colors} />}
      <RoutingCard config={config} state={state} colors={colors} />
      {Object.values(config.gateways).map((g) => (
        <GatewayCard key={g.provider} gateway={g} config={config} colors={colors} />
      ))}
      <BankSyncCard colors={colors} />
    </View>
  );
}

// ── warnings ────────────────────────────────────────────────────────────────

function Warnings({ warnings, colors }: { warnings: string[]; colors: Colors }) {
  return (
    <View style={[styles.card, { borderColor: colors.error, backgroundColor: withAlpha(colors.error, '14') }]}>
      <View style={styles.rowCenter}>
        <Ionicons name="warning-outline" size={18} color={colors.error} />
        <Text style={[styles.cardTitle, { color: colors.error }]}>
          {warnings.length === 1 ? 'Warning' : `${warnings.length} warnings`}
        </Text>
      </View>
      {warnings.map((w, i) => (
        <Text key={i} style={[styles.helper, { color: colors.onSurface }]}>• {w}</Text>
      ))}
    </View>
  );
}

// ── active routing + switch ─────────────────────────────────────────────────

function RoutingCard({
  config, state, colors,
}: {
  config: PaymentGatewayConfig;
  state: PaymentGatewaysState;
  colors: Colors;
}) {
  const { user } = useAuth();
  const editable = canChangePaymentRouting(user?.role);
  const action = useEnforcementAction();

  const routing = config.active_routing;
  const gateways = config.gateways;

  // Working selection — only what the admin changed; everything else is "as is".
  const [picked, setPicked] = useState<UpdateRoutingPayload>({});
  const [confirming, setConfirming] = useState(false);
  const [success, setSuccess] = useState<string | null>(null);

  const checkout = picked.checkout_provider ?? routing.default_checkout_provider;
  const payout = picked.payout_provider ?? routing.payout_provider;
  const checkoutChanged = checkout !== routing.default_checkout_provider;
  const payoutChanged = payout !== routing.payout_provider;
  const dirty = checkoutChanged || payoutChanged;

  const eligible = (cap: 'checkout' | 'payouts') =>
    Object.values(gateways).filter((g) => g.configured && g.capabilities?.[cap]);

  /** Everything the admin should know before real money is redirected. */
  const caveats = useMemo(() => {
    const out: string[] = [];
    const co = gateways[checkout];
    const po = gateways[payout];
    if (checkoutChanged && co?.mode === 'test') {
      out.push(`${providerLabel(checkout)} is in TEST mode — customers' checkout payments would not be real.`);
    }
    if (payoutChanged && po?.mode === 'test') {
      out.push(`${providerLabel(payout)} is in TEST mode — payouts to riders and restaurants would not actually be sent.`);
    }
    if (co && po && co.mode !== po.mode) {
      out.push(`Checkout would run in ${co.mode.toUpperCase()} mode while payouts run in ${po.mode.toUpperCase()} mode.`);
    }
    [checkoutChanged ? co : null, payoutChanged ? po : null].forEach((g) => {
      if (g?.mode_mismatch) out.push(`${providerLabel(g.provider)}'s secret and public keys are from different modes.`);
    });
    return Array.from(new Set(out));
  }, [gateways, checkout, payout, checkoutChanged, payoutChanged]);

  const summary = [
    checkoutChanged ? `Checkout: ${providerLabel(routing.default_checkout_provider)} → ${providerLabel(checkout)}` : null,
    payoutChanged ? `Payouts: ${providerLabel(routing.payout_provider)} → ${providerLabel(payout)}` : null,
  ].filter(Boolean) as string[];

  const apply = async () => {
    const body: UpdateRoutingPayload = {};
    if (checkoutChanged) body.checkout_provider = checkout;
    if (payoutChanged) body.payout_provider = payout;

    const res = await action.run((t) => updatePaymentRouting(body, t), 'Could not switch the payment routing.');
    if (!res) return;

    setConfirming(false);
    setPicked({});
    setSuccess(res.detail || 'Payment gateway routing updated.');
    if (hasGateways(res.config)) state.applyConfig(res.config);
    else await state.reload(true); // the response's config is empty in the backend's own notes
  };

  return (
    <Card colors={colors}>
      <Text style={[styles.cardTitle, { color: colors.onSurface }]}>Active routing</Text>

      <RouteRow label="Checkout" provider={routing.default_checkout_provider} gateways={gateways} colors={colors} />
      <RouteRow label="Payouts" provider={routing.payout_provider} gateways={gateways} colors={colors} />
      <RouteRow
        label="Subscriptions"
        provider={routing.subscriptions_provider}
        gateways={gateways}
        colors={colors}
        note="Can't be switched here"
      />

      {!!success && (
        <View style={styles.rowCenter}>
          <Ionicons name="checkmark-circle" size={16} color={colors.success} />
          <Text style={[styles.helper, { color: colors.success, flex: 1 }]}>{success}</Text>
        </View>
      )}

      {!editable ? (
        <Text style={[styles.helper, { color: colors.onSurfaceVariant }]}>
          Only owners and admins can change payment routing.
        </Text>
      ) : (
        <>
          <Text style={[styles.label, { color: colors.onSurfaceVariant }]}>SWITCH CHECKOUT TO</Text>
          <ProviderPills
            options={eligible('checkout')}
            value={checkout}
            colors={colors}
            disabled={action.busy || confirming}
            onChange={(p) => { setSuccess(null); setPicked((s) => ({ ...s, checkout_provider: p })); }}
          />
          <Text style={[styles.label, { color: colors.onSurfaceVariant }]}>SWITCH PAYOUTS TO</Text>
          <ProviderPills
            options={eligible('payouts')}
            value={payout}
            colors={colors}
            disabled={action.busy || confirming}
            onChange={(p) => { setSuccess(null); setPicked((s) => ({ ...s, payout_provider: p })); }}
          />
          <Text style={[styles.helper, { color: colors.onSurfaceVariant }]}>
            Only configured gateways that support the capability are listed.
          </Text>

          {dirty && !confirming && (
            <View style={styles.buttons}>
              <SecondaryButton label="Reset" onPress={() => { setPicked({}); action.clearError(); }} />
              <PrimaryButton label="Apply…" onPress={() => { setSuccess(null); setConfirming(true); }} />
            </View>
          )}

          {dirty && confirming && (
            <View style={[styles.confirmBox, { borderColor: caveats.length ? colors.error : colors.borderSubtle }]}>
              {summary.map((line) => (
                <Text key={line} style={[styles.confirmLine, { color: colors.onSurface }]}>{line}</Text>
              ))}
              {caveats.map((c) => (
                <View key={c} style={styles.rowStart}>
                  <Ionicons name="warning-outline" size={15} color={colors.error} style={{ marginTop: 1 }} />
                  <Text style={[styles.helper, { color: colors.error, flex: 1 }]}>{c}</Text>
                </View>
              ))}
              <ConfirmBar
                message="This takes effect immediately for new payments and payouts."
                confirmLabel="Switch now"
                danger={caveats.length > 0}
                busy={action.busy}
                error={action.error}
                onConfirm={apply}
                onCancel={() => { setConfirming(false); action.clearError(); }}
              />
            </View>
          )}
        </>
      )}
    </Card>
  );
}

function RouteRow({
  label, provider, gateways, colors, note,
}: {
  label: string;
  provider: string;
  gateways: Record<string, PaymentGateway>;
  colors: Colors;
  note?: string;
}) {
  const g = gateways[provider];
  return (
    <View style={[styles.routeRow, { borderTopColor: colors.borderSubtle }]}>
      <View style={{ flex: 1 }}>
        <Text style={[styles.routeLabel, { color: colors.onSurfaceVariant }]}>{label}</Text>
        {!!note && <Text style={[styles.note, { color: colors.onSurfaceVariant }]}>{note}</Text>}
      </View>
      <Text style={[styles.routeProvider, { color: colors.onSurface }]}>{providerLabel(provider)}</Text>
      {!!g && <ModeBadge mode={g.mode} colors={colors} />}
    </View>
  );
}

function ProviderPills({
  options, value, onChange, disabled, colors,
}: {
  options: PaymentGateway[];
  value: string;
  onChange: (provider: string) => void;
  disabled: boolean;
  colors: Colors;
}) {
  if (options.length === 0) {
    return <Text style={[styles.helper, { color: colors.onSurfaceVariant }]}>No configured gateway supports this.</Text>;
  }
  return (
    <View style={styles.pills}>
      {options.map((g) => {
        const on = g.provider === value;
        return (
          <Pressable
            key={g.provider}
            disabled={disabled}
            onPress={() => onChange(g.provider)}
            style={[
              styles.pill,
              { borderColor: on ? colors.primaryContainer : colors.borderSubtle, backgroundColor: on ? colors.primaryContainer : colors.surface, opacity: disabled ? 0.6 : 1 },
            ]}
          >
            <Text style={[styles.pillText, { color: on ? colors.onPrimaryContainer : colors.onSurface }]}>
              {providerLabel(g.provider)} · {g.mode}
            </Text>
          </Pressable>
        );
      })}
    </View>
  );
}

// ── one gateway ─────────────────────────────────────────────────────────────

function GatewayCard({
  gateway: g, config, colors,
}: {
  gateway: PaymentGateway;
  config: PaymentGatewayConfig;
  colors: Colors;
}) {
  const r = config.active_routing;
  const roles = [
    r.default_checkout_provider === g.provider ? 'Checkout' : null,
    r.payout_provider === g.provider ? 'Payouts' : null,
    r.subscriptions_provider === g.provider ? 'Subscriptions' : null,
  ].filter(Boolean) as string[];

  return (
    <Card colors={colors}>
      <View style={styles.headRow}>
        <Text style={[styles.cardTitle, { color: colors.onSurface, flex: 1 }]}>{providerLabel(g.provider)}</Text>
        {!g.configured ? (
          <Badge label="NOT CONFIGURED" color={colors.error} />
        ) : (
          <ModeBadge mode={g.mode} colors={colors} />
        )}
      </View>

      <Text style={[styles.helper, { color: roles.length ? colors.primaryContainer : colors.onSurfaceVariant }]}>
        {roles.length ? `Active for: ${roles.join(' · ')}` : 'Not currently used for anything'}
      </Text>

      {g.mode_mismatch && (
        <View style={styles.rowStart}>
          <Ionicons name="warning-outline" size={15} color={colors.error} style={{ marginTop: 1 }} />
          <Text style={[styles.helper, { color: colors.error, flex: 1 }]}>
            Secret key is {g.secret_key_mode}, public key is {g.public_key_mode} — fix the keys on the server.
          </Text>
        </View>
      )}

      <View style={styles.pills}>
        {CAPABILITIES.map(({ key, label }) => {
          const on = !!g.capabilities?.[key];
          return (
            <View
              key={key}
              style={[styles.capChip, { borderColor: colors.borderSubtle, opacity: on ? 1 : 0.55 }]}
            >
              <Ionicons
                name={on ? 'checkmark-circle' : 'close-circle-outline'}
                size={14}
                color={on ? colors.success : colors.onSurfaceVariant}
              />
              <Text style={[styles.capText, { color: colors.onSurface }]}>{label}</Text>
            </View>
          );
        })}
      </View>

      <KeyRow label="Secret key" value={g.secret_key_preview} mode={g.secret_key_mode} colors={colors} />
      <KeyRow label="Public key" value={g.public_key_preview} mode={g.public_key_mode} colors={colors} />
      <UrlRow label="Webhook URL" value={g.webhook_url} colors={colors} />
      <UrlRow label="Callback URL" value={g.callback_url} colors={colors} />
    </Card>
  );
}

function KeyRow({ label, value, mode, colors }: { label: string; value: string; mode: string; colors: Colors }) {
  return (
    <View style={styles.kvRow}>
      <Text style={[styles.kvLabel, { color: colors.onSurfaceVariant }]}>{label}</Text>
      <Text style={[styles.mono, { color: colors.onSurface, flex: 1 }]} numberOfLines={1}>{value || '—'}</Text>
      {!!mode && <ModeBadge mode={mode} colors={colors} small />}
    </View>
  );
}

function UrlRow({ label, value, colors }: { label: string; value: string; colors: Colors }) {
  return (
    <View style={{ gap: 2 }}>
      <Text style={[styles.kvLabel, { color: colors.onSurfaceVariant }]}>{label}</Text>
      <Text style={[styles.mono, { color: colors.onSurface }]} selectable>{value || '—'}</Text>
    </View>
  );
}

// ── bank sync ───────────────────────────────────────────────────────────────

function BankSyncCard({ colors }: { colors: Colors }) {
  const action = useEnforcementAction();
  const [result, setResult] = useState<string | null>(null);

  const sync = async () => {
    setResult(null);
    const res = await action.run((t) => syncBanks(t), 'Could not sync the bank list.');
    if (res) setResult(res.detail || 'Successfully synced banks.');
  };

  return (
    <Card colors={colors}>
      <Text style={[styles.cardTitle, { color: colors.onSurface }]}>Bank list</Text>
      <Text style={[styles.helper, { color: colors.onSurfaceVariant }]}>
        Pulls Paystack&apos;s banks and, when both Korapay keys are configured, fills in Korapay&apos;s bank code
        wherever it differs. Safe to run again.
      </Text>
      {!!result && (
        <View style={styles.rowCenter}>
          <Ionicons name="checkmark-circle" size={16} color={colors.success} />
          <Text style={[styles.helper, { color: colors.success, flex: 1 }]}>{result}</Text>
        </View>
      )}
      {!!action.error && <Text style={[styles.helper, { color: colors.error }]}>{action.error}</Text>}
      <View style={{ flexDirection: 'row' }}>
        <SecondaryButton label={action.busy ? 'Syncing…' : 'Sync banks'} icon="sync-outline" onPress={sync} disabled={action.busy} />
        {action.busy && <ActivityIndicator style={{ marginLeft: Spacing.sm }} color={colors.onSurfaceVariant} />}
      </View>
    </Card>
  );
}

// ── small pieces ────────────────────────────────────────────────────────────

function Card({ colors, children }: { colors: Colors; children: React.ReactNode }) {
  return (
    <View style={[styles.card, { backgroundColor: colors.surfaceContainer, borderColor: colors.borderSubtle }]}>
      {children}
    </View>
  );
}

function Badge({ label, color, small }: { label: string; color: string; small?: boolean }) {
  return (
    <View style={[styles.badge, { backgroundColor: withAlpha(color, '22') }, small && { paddingVertical: 1 }]}>
      <Text style={[styles.badgeText, { color }, small && { fontSize: 9 }]}>{label}</Text>
    </View>
  );
}

/** LIVE in green; TEST in the brand colour so it stands out as "not real money". */
function ModeBadge({ mode, colors, small }: { mode: string; colors: Colors; small?: boolean }) {
  const live = mode.toLowerCase() === 'live';
  return <Badge label={mode.toUpperCase()} color={live ? colors.success : colors.primaryContainer} small={small} />;
}

function GatewaySkeleton({ colors }: { colors: Colors }) {
  return (
    <View style={{ gap: Spacing.md }}>
      {[0, 1].map((i) => (
        <View key={i} style={[styles.card, { backgroundColor: colors.surfaceContainer, borderColor: colors.borderSubtle }]}>
          <Skeleton width="40%" height={16} />
          <Skeleton width="85%" height={12} />
          <Skeleton width="70%" height={12} />
          <Skeleton width="55%" height={12} />
        </View>
      ))}
    </View>
  );
}

const styles = StyleSheet.create({
  card: { borderWidth: 1, borderRadius: Radius.lg, padding: Spacing.md, gap: Spacing.xs },
  cardTitle: { fontFamily: FontFamily.heading, fontSize: 16, fontWeight: '700' },
  helper: { fontFamily: FontFamily.body, fontSize: 12, lineHeight: 17 },
  note: { fontFamily: FontFamily.body, fontSize: 10 },
  label: { fontFamily: FontFamily.mono, fontSize: 10, letterSpacing: 0.6, marginTop: Spacing.xs },
  rowCenter: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  rowStart: { flexDirection: 'row', alignItems: 'flex-start', gap: 6 },
  headRow: { flexDirection: 'row', alignItems: 'center', gap: Spacing.sm },
  buttons: { flexDirection: 'row', gap: Spacing.sm, justifyContent: 'flex-end', marginTop: Spacing.xs },
  confirmBox: { borderWidth: 1, borderRadius: Radius.md, padding: Spacing.sm, gap: Spacing.xs, marginTop: Spacing.xs },
  confirmLine: { fontFamily: FontFamily.body, fontSize: 13, fontWeight: '700' },

  routeRow: {
    flexDirection: 'row', alignItems: 'center', gap: Spacing.sm,
    borderTopWidth: StyleSheet.hairlineWidth, paddingVertical: Spacing.xs + 2,
  },
  routeLabel: { fontFamily: FontFamily.body, fontSize: 13 },
  routeProvider: { fontFamily: FontFamily.heading, fontSize: 14, fontWeight: '700' },

  pills: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  pill: { borderWidth: 1, borderRadius: Radius.full, paddingVertical: 8, paddingHorizontal: 14 },
  pillText: { fontFamily: FontFamily.body, fontSize: 12, fontWeight: '700' },

  capChip: {
    flexDirection: 'row', alignItems: 'center', gap: 5, borderWidth: 1,
    borderRadius: Radius.full, paddingVertical: 4, paddingHorizontal: 10,
  },
  capText: { fontFamily: FontFamily.body, fontSize: 11, fontWeight: '600' },

  kvRow: { flexDirection: 'row', alignItems: 'center', gap: Spacing.xs },
  kvLabel: { fontFamily: FontFamily.mono, fontSize: 10, letterSpacing: 0.4, minWidth: 74 },
  mono: { fontFamily: FontFamily.mono, fontSize: 11 },

  badge: { borderRadius: Radius.full, paddingHorizontal: 8, paddingVertical: 2 },
  badgeText: { fontFamily: FontFamily.body, fontSize: 10, fontWeight: '800', letterSpacing: 0.4 },
});
