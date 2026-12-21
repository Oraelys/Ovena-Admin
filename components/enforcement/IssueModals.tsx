/**
 * components/enforcement/IssueModals.tsx
 *
 * The three "issue" forms. Each owns its fields and calls the API itself
 * (via services/actionsApi.ts), so a screen only needs `visible`, `onClose`
 * and `onIssued` (called once, after the server accepted it — the screen
 * shows the toast and refreshes the lists).
 *
 *   <IssuePenaltyModal>     POST /api/admin/penalties/
 *       user + profile (role) + points + category + reason. The SERVER adds
 *       the points up: 3 active points auto-trigger a temporary suspension,
 *       6 a permanent one — which is why the screen refreshes suspensions too.
 *
 *   <IssueSuspensionModal>  POST /api/admin/suspensions/
 *       scope: profile (one role of one user) · account (every profile of a
 *       user) · business (the whole business). Fields shown depend on scope.
 *
 *   <IssueIdentityBanModal> POST /api/admin/identity-bans/
 *       Bans several linked accounts AND denylists identifiers (phones,
 *       emails, BVNs, NINs, bank accounts, devices) so they can't just
 *       re-register. Two steps — form, then a summary to confirm — because
 *       it is the widest-reaching action in the app.
 *
 * Validation here is only "is the required thing filled in"; every real
 * rule (does the user have that profile, is the role valid …) is the
 * server's, and its message is shown inline.
 */

import React, { useEffect, useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';

import { BusinessIdField, UserIdField, UserIdsField } from '@/components/enforcement/pickers';
import {
  ChipSelect,
  ErrorText,
  FormModal,
  Hint,
  PrimaryButton,
  SecondaryButton,
  Stepper,
  SwitchRow,
  TextField,
} from '@/components/enforcement/ui';
import { FontFamily, Spacing } from '@/constants/theme';
import { useTheme } from '@/context/ThemeContext';
import { useEnforcementAction } from '@/hooks/useEnforcementAction';
import { issueIdentityBan, issuePenalty, issueSuspension } from '@/services/actionsApi';
import { BanLevel, EnforcementTarget, SuspensionLevel, SuspensionScope } from '@/types/enforcement';
import { isoDaysFromNow, splitList, toPositiveInt } from '@/utils/enforcement';
import { ROLE_LABEL } from '@/utils/roles';

/** The profile types a user can hold — spelled the way the user-detail
 *  endpoint keys them. ⚠️ The enforcement endpoints take `role` as a free
 *  string; if the backend wants another spelling, change it here. */
const ROLE_OPTIONS = (['customer', 'driver', 'business_admin', 'business_staff'] as const).map((key) => ({
  key: key as string,
  label: ROLE_LABEL[key],
}));

type Props = {
  visible: boolean;
  onClose: () => void;
  onIssued: () => void;
  /** When set, the form is locked to this user / profile (see EnforcementTarget). */
  target?: EnforcementTarget;
};

/** "Applies to …" box that replaces the pickers when the target is fixed. */
function TargetBanner({ caption, label }: { caption: string; label: string }) {
  const { colors } = useTheme();
  return (
    <View style={[styles.target, { backgroundColor: colors.surface, borderColor: colors.borderSubtle }]}>
      <Text style={[styles.targetCaption, { color: colors.onSurfaceVariant }]}>{caption}</Text>
      <Text style={[styles.targetLabel, { color: colors.onSurface }]} numberOfLines={2}>{label}</Text>
    </View>
  );
}

// ════════════════════════════════════════════════════════════════════════════
// Penalty
// ════════════════════════════════════════════════════════════════════════════

export function IssuePenaltyModal({ visible, onClose, onIssued, target }: Props) {
  const { busy, error, run, clearError } = useEnforcementAction();
  const [formError, setFormError] = useState<string | null>(null);

  const [userId, setUserId] = useState('');
  const [role, setRole] = useState('');
  const [points, setPoints] = useState(1);
  const [category, setCategory] = useState('other');
  const [reason, setReason] = useState('');
  const [businessId, setBusinessId] = useState('');
  const [expiresDays, setExpiresDays] = useState('');
  const [evidence, setEvidence] = useState('');

  useEffect(() => {
    if (!visible) return;
    setUserId(target ? String(target.userId) : '');
    setRole(target?.role ?? '');
    setPoints(1); setCategory('other'); setReason('');
    setBusinessId(target?.businessId ? String(target.businessId) : '');
    setExpiresDays(''); setEvidence('');
    setFormError(null); clearError();
  }, [visible]);

  const submit = async () => {
    setFormError(null);
    const uid = toPositiveInt(userId);
    if (!uid) return setFormError('Enter or pick a user.');
    if (!role) return setFormError("Choose which of the user's profiles this penalty is for.");
    if (!reason.trim()) return setFormError('A reason is required.');

    let expires_at: string | undefined;
    if (expiresDays.trim()) {
      const d = toPositiveInt(expiresDays);
      if (!d) return setFormError('Expiry must be a whole number of days.');
      expires_at = isoDaysFromNow(d);
    }
    let business_id: number | undefined;
    if (businessId.trim()) {
      business_id = toPositiveInt(businessId) ?? undefined;
      if (!business_id) return setFormError('Business ID must be a positive number.');
    }

    const res = await run(
      (token) =>
        issuePenalty(
          {
            user_id: uid,
            role,
            reason: reason.trim(),
            points,
            category: category.trim() || 'other',
            business_id,
            expires_at,
            evidence_asset_ids: splitList(evidence),
          },
          token,
        ),
      'Could not issue the penalty.',
    );
    if (res) onIssued();
  };

  return (
    <FormModal
      visible={visible}
      title="Issue penalty"
      subtitle={target ? 'Adds penalty points to this profile.' : "Adds penalty points to one of the user's profiles."}
      busy={busy}
      onClose={onClose}
      footer={
        <>
          <SecondaryButton label="Cancel" onPress={onClose} disabled={busy} />
          <PrimaryButton label="Issue penalty" onPress={submit} loading={busy} />
        </>
      }
    >
      {target ? (
        <TargetBanner caption="Applies to" label={target.label} />
      ) : (
        <>
          <UserIdField value={userId} onChange={setUserId} />
          <ChipSelect label="Profile" options={ROLE_OPTIONS} value={role} onChange={setRole} disabled={busy} />
        </>
      )}
      <Stepper
        label="Points"
        value={points}
        min={1}
        max={10}
        onChange={setPoints}
        hint="3 active points trigger a temporary suspension, 6 a permanent one."
      />
      <TextField label="Category" value={category} onChangeText={setCategory} placeholder="other" editable={!busy} />
      <TextField
        label="Reason"
        value={reason}
        onChangeText={setReason}
        placeholder="What happened?"
        multiline
        autoCapitalize="sentences"
        editable={!busy}
      />
      {!target && (
        <BusinessIdField label="Business (optional)" value={businessId} onChange={setBusinessId} hint="Only if this is tied to a specific business." />
      )}
      <TextField
        label="Expires in (days, optional)"
        value={expiresDays}
        onChangeText={(t) => setExpiresDays(t.replace(/[^0-9]/g, ''))}
        placeholder="Leave blank for the server's default"
        keyboardType="number-pad"
        editable={!busy}
      />
      <TextField
        label="Evidence asset IDs (optional)"
        value={evidence}
        onChangeText={setEvidence}
        placeholder="Comma separated UUIDs"
        multiline
        editable={!busy}
      />
      <ErrorText message={formError ?? error} />
    </FormModal>
  );
}

// ════════════════════════════════════════════════════════════════════════════
// Suspension
// ════════════════════════════════════════════════════════════════════════════

const SCOPE_OPTIONS: { key: SuspensionScope; label: string }[] = [
  { key: 'profile', label: 'One profile' },
  { key: 'account', label: 'Whole account' },
  { key: 'business', label: 'Whole business' },
];

const LEVEL_OPTIONS: { key: SuspensionLevel; label: string }[] = [
  { key: 'temporary', label: 'Temporary' },
  { key: 'permanent', label: 'Permanent' },
];

const SCOPE_HINT: Record<SuspensionScope, string> = {
  profile: 'Blocks one profile (e.g. only their driver profile); the user keeps their others.',
  account: 'Blocks every profile the user has.',
  business: 'Blocks the business and everything under it.',
};

export function IssueSuspensionModal({ visible, onClose, onIssued, target }: Props) {
  const { busy, error, run, clearError } = useEnforcementAction();
  const [formError, setFormError] = useState<string | null>(null);

  const [scope, setScope] = useState<SuspensionScope>('profile');
  const [level, setLevel] = useState<SuspensionLevel>('temporary');
  const [userId, setUserId] = useState('');
  const [role, setRole] = useState('');
  const [businessId, setBusinessId] = useState('');
  const [reason, setReason] = useState('');
  const [restrictions, setRestrictions] = useState('');
  const [days, setDays] = useState('7');
  const [revoke, setRevoke] = useState(false);

  useEffect(() => {
    if (!visible) return;
    setScope('profile'); setLevel('temporary');
    setUserId(target ? String(target.userId) : '');
    setRole(target?.role ?? '');
    setBusinessId(target?.businessId ? String(target.businessId) : '');
    setReason(''); setRestrictions(''); setDays('7'); setRevoke(false);
    setFormError(null); clearError();
  }, [visible]);

  const submit = async () => {
    setFormError(null);
    const uid = toPositiveInt(userId);
    const bid = toPositiveInt(businessId);

    if (scope !== 'business' && !uid) return setFormError('Enter or pick a user.');
    if (scope === 'profile' && !role) return setFormError('Choose which profile to suspend.');
    if (scope === 'business' && !bid) return setFormError('Enter or pick a business.');
    if (businessId.trim() && !bid) return setFormError('Business ID must be a positive number.');
    if (!reason.trim()) return setFormError('A reason is required.');

    let duration_days: number | undefined;
    if (level === 'temporary') {
      const d = toPositiveInt(days);
      if (!d) return setFormError('Enter how many days the suspension lasts.');
      duration_days = d;
    }

    const res = await run(
      (token) =>
        issueSuspension(
          {
            scope,
            level,
            user_id: scope === 'business' ? undefined : (uid ?? undefined),
            role: scope === 'profile' ? role : '',
            business_id: bid ?? undefined,
            reason: reason.trim(),
            restrictions: splitList(restrictions),
            duration_days,
            revoke_tokens: revoke,
          },
          token,
        ),
      'Could not issue the suspension.',
    );
    if (res) onIssued();
  };

  return (
    <FormModal
      visible={visible}
      title="Issue suspension"
      subtitle={SCOPE_HINT[scope]}
      busy={busy}
      onClose={onClose}
      footer={
        <>
          <SecondaryButton label="Cancel" onPress={onClose} disabled={busy} />
          <PrimaryButton label="Suspend" onPress={submit} loading={busy} danger />
        </>
      }
    >
      {target ? (
        <TargetBanner caption="Suspends this profile" label={target.label} />
      ) : (
        <ChipSelect label="Scope" options={SCOPE_OPTIONS} value={scope} onChange={setScope} disabled={busy} />
      )}
      <ChipSelect label="Level" options={LEVEL_OPTIONS} value={level} onChange={setLevel} disabled={busy} />

      {!target && scope !== 'business' && <UserIdField value={userId} onChange={setUserId} />}
      {!target && scope === 'profile' && (
        <ChipSelect label="Profile" options={ROLE_OPTIONS} value={role} onChange={setRole} disabled={busy} />
      )}
      {!target && scope === 'business' && <BusinessIdField label="Business" value={businessId} onChange={setBusinessId} />}
      {!target && scope === 'profile' && (
        <BusinessIdField
          label="Business (optional)"
          value={businessId}
          onChange={setBusinessId}
          hint="For a business-side profile, the business it belongs to."
        />
      )}

      {level === 'temporary' && (
        <TextField
          label="Duration (days)"
          value={days}
          onChangeText={(t) => setDays(t.replace(/[^0-9]/g, ''))}
          keyboardType="number-pad"
          editable={!busy}
        />
      )}
      <TextField
        label="Reason"
        value={reason}
        onChangeText={setReason}
        placeholder="Why is this being suspended?"
        multiline
        autoCapitalize="sentences"
        editable={!busy}
      />
      <TextField
        label="Restrictions (optional)"
        value={restrictions}
        onChangeText={setRestrictions}
        placeholder="Comma separated"
        hint="Leave blank for the server's default restrictions."
        editable={!busy}
      />
      <SwitchRow
        label="Sign them out now"
        hint="Revokes their active sessions so the suspension applies immediately."
        value={revoke}
        onChange={setRevoke}
        disabled={busy}
      />
      <ErrorText message={formError ?? error} />
    </FormModal>
  );
}

// ════════════════════════════════════════════════════════════════════════════
// Identity ban
// ════════════════════════════════════════════════════════════════════════════

const BAN_LEVEL_OPTIONS: { key: BanLevel; label: string }[] = [
  { key: 'permanent', label: 'Permanent' },
  { key: 'temporary', label: 'Temporary' },
];

interface BanDraft {
  userIds: number[];
  phones: string[];
  emails: string[];
  bvns: string[];
  nins: string[];
  bankAccounts: string[];
  deviceIds: string[];
}

export function IssueIdentityBanModal({ visible, onClose, onIssued, target }: Props) {
  const { colors } = useTheme();
  const { busy, error, run, clearError } = useEnforcementAction();
  const [formError, setFormError] = useState<string | null>(null);
  const [step, setStep] = useState<'form' | 'confirm'>('form');

  const [level, setLevel] = useState<BanLevel>('permanent');
  const [reason, setReason] = useState('');
  const [userIds, setUserIds] = useState('');
  const [phones, setPhones] = useState('');
  const [emails, setEmails] = useState('');
  const [bvns, setBvns] = useState('');
  const [nins, setNins] = useState('');
  const [bankAccounts, setBankAccounts] = useState('');
  const [deviceIds, setDeviceIds] = useState('');
  const [days, setDays] = useState('30');
  const [revoke, setRevoke] = useState(true);

  useEffect(() => {
    if (!visible) return;
    setStep('form'); setLevel('permanent'); setReason(''); setUserIds(target ? String(target.userId) : ''); setPhones(''); setEmails('');
    setBvns(''); setNins(''); setBankAccounts(''); setDeviceIds(''); setDays('30'); setRevoke(true);
    setFormError(null); clearError();
  }, [visible]);

  const draft = (): BanDraft => ({
    userIds: splitList(userIds).map(Number).filter((n) => Number.isInteger(n) && n > 0),
    phones: splitList(phones),
    emails: splitList(emails),
    bvns: splitList(bvns),
    nins: splitList(nins),
    bankAccounts: splitList(bankAccounts),
    deviceIds: splitList(deviceIds),
  });

  const total = (d: BanDraft) =>
    d.userIds.length + d.phones.length + d.emails.length + d.bvns.length + d.nins.length +
    d.bankAccounts.length + d.deviceIds.length;

  const review = () => {
    setFormError(null);
    if (!reason.trim()) return setFormError('A reason is required.');
    if (total(draft()) === 0) return setFormError('Add at least one user or identifier to ban.');
    if (level === 'temporary' && !toPositiveInt(days)) return setFormError('Enter how many days the ban lasts.');
    setStep('confirm');
  };

  const submit = async () => {
    const d = draft();
    const res = await run(
      (token) =>
        issueIdentityBan(
          {
            reason: reason.trim(),
            level,
            user_ids: d.userIds,
            phones: d.phones,
            emails: d.emails,
            bvns: d.bvns,
            nins: d.nins,
            bank_accounts: d.bankAccounts,
            device_ids: d.deviceIds,
            expires_at: level === 'temporary' ? isoDaysFromNow(toPositiveInt(days) ?? 1) : undefined,
            revoke_tokens: revoke,
          },
          token,
        ),
      'Could not issue the ban.',
    );
    if (res) onIssued();
  };

  const d = draft();
  const summary: [string, number][] = [
    ['Accounts', d.userIds.length],
    ['Phone numbers', d.phones.length],
    ['Emails', d.emails.length],
    ['BVNs', d.bvns.length],
    ['NINs', d.nins.length],
    ['Bank accounts', d.bankAccounts.length],
    ['Devices', d.deviceIds.length],
  ];

  return (
    <FormModal
      visible={visible}
      title={step === 'form' ? 'Ban identities' : 'Confirm ban'}
      subtitle={
        step === 'form'
          ? target
            ? 'Bans this whole account. Add identifiers to denylist them too.'
            : 'Bans the linked accounts and denylists the identifiers below.'
          : `${level === 'permanent' ? 'Permanent' : `${days}-day`} ban — this is hard to undo in bulk.`
      }
      busy={busy}
      onClose={onClose}
      footer={
        step === 'form' ? (
          <>
            <SecondaryButton label="Cancel" onPress={onClose} />
            <PrimaryButton label="Review" onPress={review} />
          </>
        ) : (
          <>
            <SecondaryButton label="Back" onPress={() => { clearError(); setStep('form'); }} disabled={busy} />
            <PrimaryButton label="Ban now" onPress={submit} loading={busy} danger />
          </>
        )
      }
    >
      {step === 'form' ? (
        <>
          <ChipSelect label="Level" options={BAN_LEVEL_OPTIONS} value={level} onChange={setLevel} />
          {level === 'temporary' && (
            <TextField
              label="Duration (days)"
              value={days}
              onChangeText={(t) => setDays(t.replace(/[^0-9]/g, ''))}
              keyboardType="number-pad"
            />
          )}
          <TextField
            label="Reason"
            value={reason}
            onChangeText={setReason}
            placeholder="Why are these identities being banned?"
            multiline
            autoCapitalize="sentences"
          />
          {target ? (
            <TargetBanner caption="Bans the whole account" label={target.label} />
          ) : (
            <UserIdsField value={userIds} onChange={setUserIds} />
          )}
          <TextField label="Phone numbers" value={phones} onChangeText={setPhones} placeholder="Comma or line separated" multiline />
          <TextField label="Emails" value={emails} onChangeText={setEmails} placeholder="Comma or line separated" multiline />
          <TextField label="BVNs" value={bvns} onChangeText={setBvns} placeholder="Comma or line separated" multiline />
          <TextField label="NINs" value={nins} onChangeText={setNins} placeholder="Comma or line separated" multiline />
          <TextField label="Bank accounts" value={bankAccounts} onChangeText={setBankAccounts} placeholder="Comma or line separated" multiline />
          <TextField label="Device IDs" value={deviceIds} onChangeText={setDeviceIds} placeholder="Comma or line separated" multiline />
          <SwitchRow
            label="Sign them out now"
            hint="Revokes the sessions of the accounts above immediately."
            value={revoke}
            onChange={setRevoke}
          />
          <ErrorText message={formError} />
        </>
      ) : (
        <>
          <Text style={[styles.reason, { color: colors.onSurface }]}>{reason.trim()}</Text>
          <View style={styles.summary}>
            {summary
              .filter(([, n]) => n > 0)
              .map(([label, n]) => (
                <View key={label} style={styles.summaryRow}>
                  <Text style={[styles.summaryLabel, { color: colors.onSurfaceVariant }]}>{label}</Text>
                  <Text style={[styles.summaryValue, { color: colors.onSurface }]}>{n}</Text>
                </View>
              ))}
          </View>
          <Hint>
            {revoke ? 'Active sessions will be revoked. ' : 'Active sessions are left alone. '}
            Every account linked to these identifiers is included.
          </Hint>
          <ErrorText message={error} />
        </>
      )}
    </FormModal>
  );
}

const styles = StyleSheet.create({
  target: { borderWidth: 1, borderRadius: 8, padding: Spacing.sm, gap: 2, marginTop: Spacing.xs },
  targetCaption: { fontFamily: FontFamily.mono, fontSize: 10, letterSpacing: 0.4, textTransform: 'uppercase' },
  targetLabel: { fontFamily: FontFamily.heading, fontSize: 14, fontWeight: '700' },
  reason: { fontFamily: FontFamily.body, fontSize: 13, lineHeight: 18 },
  summary: { gap: 6, marginVertical: Spacing.xs },
  summaryRow: { flexDirection: 'row', justifyContent: 'space-between' },
  summaryLabel: { fontFamily: FontFamily.body, fontSize: 13 },
  summaryValue: { fontFamily: FontFamily.heading, fontSize: 14, fontWeight: '700' },
});
