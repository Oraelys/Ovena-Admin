/**
 * components/drivers/DriverReviewSheet.tsx
 *
 * Full-height slide-up sheet for reviewing ONE driver. It is where the
 * three driver endpoints are used:
 *
 *   Approve driver            → POST …/drivers/{id}/approve/          (confirm alert)
 *   Suspend / Block / Activate→ POST …/drivers/{id}/status/           { action, reason }
 *   Approve / Reject document → POST …/drivers/{id}/documents/{doc}/review/
 *
 * Reasons are typed INLINE (an expanding panel under the buttons / under
 * the document) rather than in a nested popup — a Modal on top of this
 * sheet's own Modal is unreliable on iOS.
 *
 * Rules enforced client-side (the server has the final say):
 *   - Suspend and Block require a reason; Activate's is optional.
 *   - Rejecting a document requires a reason.
 *   - Only one request runs at a time (`busy`), so double-taps can't fire twice.
 *
 * After each success the sheet calls onDriverPatched(id, patch) so the list
 * behind it updates immediately: approval / active flags, and one fewer
 * pending document when a pending document is reviewed.
 *
 * ── Documents ──
 * ⚠️ The documents LIST endpoint isn't in the Swagger report; see
 * fetchDriverDocuments() in appDataApi.ts. If it 404s, this sheet says so
 * and shows a "review by document ID" form so the review endpoint is still
 * usable. The file/URL field name is also unconfirmed — documentUrl()
 * searches for it, and a document with no detectable file shows a notice
 * instead of a preview.
 */

import { Ionicons } from '@expo/vector-icons';
import React, { useCallback, useEffect, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  Image,
  KeyboardAvoidingView,
  Linking,
  Modal,
  Platform,
  Pressable,
  ScrollView,
  StatusBar,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { FontFamily, Radius, Spacing } from '@/constants/theme';
import { useAuth } from '@/context/AuthContext';
import { useTheme } from '@/context/ThemeContext';
import { AppDataApiError, fetchDriverDocuments } from '@/services/appDataApi';
import {
  approveDriver,
  DriverActionsApiError,
  reviewDriverDocument,
  setDriverStatus,
} from '@/services/actionsApi';
import {
  DocumentReviewStatus,
  DriverDocument,
  DriverStatusAction,
  ManagedDriver,
} from '@/types/driverManagement';
import {
  availabilityLabel,
  docState,
  documentUrl,
  driverName,
  flagsPatch,
  humanize,
  isActive,
  isApproved,
  isImageUrl,
} from '@/utils/drivers';
import { withAlpha } from '@/utils/format';

type Colors = ReturnType<typeof useTheme>['colors'];
type Banner = { kind: 'success' | 'error'; text: string };

const STATUS_COPY: Record<'suspend' | 'block' | 'activate', { title: string; confirm: string; required: boolean; hint: string }> = {
  suspend:  { title: 'Suspend driver',  confirm: 'Suspend',  required: true,  hint: 'e.g. Vehicle inspection required' },
  block:    { title: 'Block driver',    confirm: 'Block',    required: true,  hint: 'e.g. Fraudulent documents' },
  activate: { title: 'Activate driver', confirm: 'Activate', required: false, hint: 'e.g. Inspection passed' },
};

interface Props {
  driver: ManagedDriver | null;
  visible: boolean;
  onClose: () => void;
  onDriverPatched: (id: number, patch: Partial<ManagedDriver>) => void;
}

export function DriverReviewSheet({ driver, visible, onClose, onDriverPatched }: Props) {
  const { colors } = useTheme();
  const { tokens } = useAuth();
  const token = tokens?.accessToken;
  const driverId = driver?.id ?? null;

  const [docs, setDocs] = useState<DriverDocument[] | null>(null);
  const [docsLoading, setDocsLoading] = useState(false);
  const [docsError, setDocsError] = useState<{ message: string; endpointMissing: boolean } | null>(null);
  const [banner, setBanner] = useState<Banner | null>(null);
  const [busy, setBusy] = useState<string | null>(null);

  const [statusPanel, setStatusPanel] = useState<'suspend' | 'block' | 'activate' | null>(null);
  const [statusReason, setStatusReason] = useState('');
  const [rejectingId, setRejectingId] = useState<number | null>(null);
  const [rejectReason, setRejectReason] = useState('');

  const loadDocs = useCallback(async () => {
    if (driverId == null || !token) return;
    setDocsLoading(true);
    setDocsError(null);
    try {
      setDocs(await fetchDriverDocuments(driverId, token));
    } catch (err) {
      const status = err instanceof AppDataApiError ? err.status : undefined;
      setDocs(null);
      setDocsError({
        message: err instanceof AppDataApiError ? err.message : 'Failed to load documents',
        endpointMissing: status === 404 || status === 405,
      });
    } finally {
      setDocsLoading(false);
    }
  }, [driverId, token]);

  // Fresh state every time the sheet opens (or switches driver).
  useEffect(() => {
    if (!visible) return;
    setDocs(null);
    setBanner(null);
    setStatusPanel(null);
    setStatusReason('');
    setRejectingId(null);
    setRejectReason('');
    loadDocs();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [visible, driverId]);

  const errText = (err: unknown, fallback: string) =>
    err instanceof DriverActionsApiError ? err.message : fallback;

  // ── Approve driver ──────────────────────────────────────────────────────
  const confirmApprove = () => {
    if (!driver) return;
    Alert.alert('Approve driver?', `${driverName(driver)} will be marked approved.`, [
      { text: 'Cancel', style: 'cancel' },
      { text: 'Approve', onPress: runApprove },
    ]);
  };

  const runApprove = async () => {
    if (!driver || !token || busy) return;
    setBusy('approve');
    setBanner(null);
    try {
      const res = await approveDriver(driver.id, token);
      onDriverPatched(driver.id, flagsPatch(driver, { is_approved: res.is_approved ?? true }));
      setBanner({ kind: 'success', text: `${driverName(driver)} approved.` });
    } catch (err) {
      setBanner({ kind: 'error', text: errText(err, 'Could not approve the driver.') });
    } finally {
      setBusy(null);
    }
  };

  // ── Suspend / Block / Activate ──────────────────────────────────────────
  const openStatusPanel = (action: 'suspend' | 'block' | 'activate') => {
    setStatusPanel(action);
    setStatusReason('');
    setRejectingId(null);
    setBanner(null);
  };

  const runStatus = async () => {
    if (!driver || !token || busy || !statusPanel) return;
    const copy = STATUS_COPY[statusPanel];
    if (copy.required && !statusReason.trim()) {
      setBanner({ kind: 'error', text: 'A reason is required.' });
      return;
    }
    setBusy('status');
    setBanner(null);
    try {
      const action: DriverStatusAction = statusPanel;
      const res = await setDriverStatus(driver.id, { action, reason: statusReason }, token);
      onDriverPatched(
        driver.id,
        flagsPatch(driver, {
          is_active: res.is_active ?? action === 'activate',
          ...(res.is_approved !== undefined ? { is_approved: res.is_approved } : {}),
        }),
      );
      setBanner({
        kind: 'success',
        text: `${driverName(driver)} ${action === 'activate' ? 'activated' : action === 'block' ? 'blocked' : 'suspended'}.`,
      });
      setStatusPanel(null);
      setStatusReason('');
    } catch (err) {
      setBanner({ kind: 'error', text: errText(err, 'Could not change the driver status.') });
    } finally {
      setBusy(null);
    }
  };

  // ── Document review ─────────────────────────────────────────────────────
  // Returns true on success. `doc` is null for the manual (by-ID) form.
  const runReview = async (
    docId: number,
    status: DocumentReviewStatus,
    reason: string,
    doc: DriverDocument | null,
  ): Promise<boolean> => {
    if (!driver || !token || busy) return false;
    if (status === 'rejected' && !reason.trim()) {
      setBanner({ kind: 'error', text: 'A reason is required to reject a document.' });
      return false;
    }
    setBusy(`doc:${docId}`);
    setBanner(null);
    try {
      const res = await reviewDriverDocument(
        driver.id,
        docId,
        { status, rejection_reason: status === 'rejected' ? reason : '' },
        token,
      );
      if (doc) {
        setDocs((prev) =>
          (prev ?? []).map((d) =>
            d.id === docId
              ? { ...d, status: res.status ?? status, rejection_reason: status === 'rejected' ? reason.trim() : '' }
              : d,
          ),
        );
        if (docState(doc) === 'pending') {
          onDriverPatched(driver.id, {
            pending_documents_count: Math.max(0, (driver.pending_documents_count ?? 0) - 1),
          });
        }
      }
      setBanner({
        kind: 'success',
        text: `${humanize(res.doc_type ?? doc?.doc_type) || `Document ${docId}`} ${status}.`,
      });
      return true;
    } catch (err) {
      setBanner({ kind: 'error', text: errText(err, 'Could not review the document.') });
      return false;
    } finally {
      setBusy(null);
    }
  };

  const submitReject = async (doc: DriverDocument) => {
    const ok = await runReview(doc.id, 'rejected', rejectReason, doc);
    if (ok) {
      setRejectingId(null);
      setRejectReason('');
    }
  };

  // ── render ──────────────────────────────────────────────────────────────
  // Android draws this modal edge-to-edge, under the status bar; iOS's
  // pageSheet already starts below it.
  const insets = useSafeAreaInsets();
  const topPad = Platform.OS === 'android' ? Math.max(insets.top, StatusBar.currentHeight ?? 0) : 0;
  const approved = driver ? isApproved(driver) : false;
  const active = driver ? isActive(driver) : true;

  return (
    <Modal
      visible={visible}
      animationType="slide"
      presentationStyle="pageSheet"
      statusBarTranslucent
      onRequestClose={onClose}
    >
      <KeyboardAvoidingView
        style={[styles.sheet, { backgroundColor: colors.background, paddingTop: topPad }]}
        behavior={Platform.OS === 'ios' ? 'padding' : undefined}
      >
        <View style={[styles.sheetHeader, { borderBottomColor: colors.borderSubtle }]}>
          <Text style={[styles.sheetTitle, { color: colors.onSurface }]} numberOfLines={1}>
            {driver ? driverName(driver) : 'Driver'}
          </Text>
          <Pressable onPress={onClose} hitSlop={10} style={[styles.closeBtn, { backgroundColor: colors.surfaceContainer }]}>
            <Ionicons name="close" size={18} color={colors.onSurface} />
          </Pressable>
        </View>

        <ScrollView
          contentContainerStyle={styles.content}
          showsVerticalScrollIndicator={false}
          keyboardShouldPersistTaps="handled"
        >
          {!driver ? (
            <Text style={[styles.muted, { color: colors.onSurfaceVariant }]}>This driver is no longer in the list.</Text>
          ) : (
            <>
              {/* ── identity ── */}
              <View style={styles.pillRow}>
                <Pill
                  label={approved ? 'Approved' : 'Awaiting approval'}
                  color={approved ? colors.success : colors.primaryContainer}
                />
                <Pill label={active ? 'Active' : 'Inactive'} color={active ? colors.success : colors.error} />
                <Pill label={availabilityLabel(driver)} color={colors.onSurfaceVariant} />
              </View>
              <Text style={[styles.muted, { color: colors.onSurfaceVariant }]}>
                {[
                  driver.vehicle_type ? humanize(driver.vehicle_type) : 'No vehicle type',
                  driver.vehicle_make || null,
                  driver.vehicle_number || null,
                ].filter(Boolean).join(' · ')}
              </Text>
              <View style={[styles.factsRow, { borderColor: colors.borderSubtle }]}>
                <Fact value={String(driver.total_deliveries ?? 0)} label="Deliveries" colors={colors} />
                <Fact value={`★ ${driver.avg_rating ?? '—'}`} label="Rating" colors={colors} />
                <Fact
                  value={driver.latest_onboarding_status ? humanize(driver.latest_onboarding_status) : 'Not started'}
                  label="Onboarding"
                  colors={colors}
                />
              </View>
              {!!(driver.user?.email || driver.user?.phone_number) && (
                <Text style={[styles.muted, { color: colors.onSurfaceVariant }]} selectable>
                  {[driver.user?.email, driver.user?.phone_number].filter(Boolean).join(' · ')}
                </Text>
              )}

              {!!banner && <BannerBox banner={banner} colors={colors} />}

              {/* ── account actions ── */}
              <SectionTitle title="Driver account" colors={colors} />
              <View style={styles.buttonRow}>
                {!approved && (
                  <ActionBtn
                    label="Approve driver"
                    icon="checkmark-circle-outline"
                    tone="primary"
                    onPress={confirmApprove}
                    loading={busy === 'approve'}
                    disabled={!!busy}
                    colors={colors}
                  />
                )}
                {active ? (
                  <ActionBtn label="Suspend" icon="pause-circle-outline" tone="danger" onPress={() => openStatusPanel('suspend')} disabled={!!busy} colors={colors} />
                ) : (
                  <ActionBtn label="Activate" icon="play-circle-outline" tone="success" onPress={() => openStatusPanel('activate')} disabled={!!busy} colors={colors} />
                )}
                <ActionBtn label="Block" icon="ban-outline" tone="danger" onPress={() => openStatusPanel('block')} disabled={!!busy} colors={colors} />
              </View>

              {statusPanel && (
                <ReasonPanel
                  title={STATUS_COPY[statusPanel].title}
                  label={STATUS_COPY[statusPanel].required ? 'Reason (required)' : 'Reason (optional)'}
                  placeholder={STATUS_COPY[statusPanel].hint}
                  value={statusReason}
                  onChange={setStatusReason}
                  confirmLabel={STATUS_COPY[statusPanel].confirm}
                  danger={statusPanel !== 'activate'}
                  loading={busy === 'status'}
                  onConfirm={runStatus}
                  onCancel={() => { setStatusPanel(null); setStatusReason(''); }}
                  colors={colors}
                />
              )}

              {/* ── documents ── */}
              <SectionTitle
                title="Documents"
                meta={docs ? `${docs.filter((d) => docState(d) === 'pending').length} pending` : undefined}
                colors={colors}
              />
              {docsLoading ? (
                <ActivityIndicator color={colors.primaryContainer} style={{ paddingVertical: Spacing.md }} />
              ) : docsError ? (
                <View style={{ gap: Spacing.sm }}>
                  <Text style={[styles.muted, { color: colors.error }]}>
                    {docsError.endpointMissing
                      ? "Couldn't load this driver's documents — the documents list endpoint isn't available (HTTP 404/405). You can still review a document by its ID below."
                      : docsError.message}
                  </Text>
                  <Pressable onPress={loadDocs} hitSlop={8}>
                    <Text style={[styles.link, { color: colors.primaryContainer }]}>Retry</Text>
                  </Pressable>
                  <ManualReviewCard
                    disabled={!!busy}
                    onReview={(id, status, reason) => runReview(id, status, reason, null)}
                    colors={colors}
                  />
                </View>
              ) : docs && docs.length === 0 ? (
                <Text style={[styles.muted, { color: colors.onSurfaceVariant }]}>No documents uploaded yet.</Text>
              ) : (
                docs?.map((doc) => (
                  <DocumentCard
                    key={doc.id}
                    doc={doc}
                    busy={busy}
                    rejecting={rejectingId === doc.id}
                    rejectReason={rejectReason}
                    onRejectReason={setRejectReason}
                    onApprove={() => runReview(doc.id, 'approved', '', doc)}
                    onStartReject={() => { setRejectingId(doc.id); setRejectReason(''); setStatusPanel(null); setBanner(null); }}
                    onCancelReject={() => { setRejectingId(null); setRejectReason(''); }}
                    onConfirmReject={() => submitReject(doc)}
                    colors={colors}
                  />
                ))
              )}
            </>
          )}
        </ScrollView>
      </KeyboardAvoidingView>
    </Modal>
  );
}

// ════════════════════════════════════════════════════════════════════════════
// Pieces
// ════════════════════════════════════════════════════════════════════════════

function DocumentCard({
  doc, busy, rejecting, rejectReason, onRejectReason, onApprove, onStartReject, onCancelReject, onConfirmReject, colors,
}: {
  doc: DriverDocument;
  busy: string | null;
  rejecting: boolean;
  rejectReason: string;
  onRejectReason: (v: string) => void;
  onApprove: () => void;
  onStartReject: () => void;
  onCancelReject: () => void;
  onConfirmReject: () => void;
  colors: Colors;
}) {
  const [imageFailed, setImageFailed] = useState(false);
  const state = docState(doc);
  const url = documentUrl(doc);
  const stateColor = state === 'approved' ? colors.success : state === 'rejected' ? colors.error : colors.primaryContainer;
  const thisBusy = busy === `doc:${doc.id}`;
  const date = doc.uploaded_at ?? doc.created_at;

  return (
    <View style={[styles.docCard, { backgroundColor: colors.surfaceContainer, borderColor: colors.borderSubtle }]}>
      <View style={styles.docTop}>
        <Pressable
          disabled={!url}
          onPress={() => url && Linking.openURL(url).catch(() => {})}
          style={[styles.thumb, { backgroundColor: colors.surfaceContainerHigh }]}
        >
          {url && isImageUrl(url) && !imageFailed ? (
            <Image source={{ uri: url }} style={styles.thumbImage} onError={() => setImageFailed(true)} />
          ) : (
            <Ionicons name={url ? 'document-text-outline' : 'help-circle-outline'} size={24} color={colors.onSurfaceVariant} />
          )}
        </Pressable>
        <View style={styles.docInfo}>
          <Text style={[styles.docTitle, { color: colors.onSurface }]} numberOfLines={1}>
            {humanize(doc.doc_type) || `Document ${doc.id}`}
          </Text>
          <Pill label={humanize(doc.status) || 'Pending'} color={stateColor} />
          <Text style={[styles.tiny, { color: colors.onSurfaceVariant }]}>
            {date ? `Uploaded ${new Date(date).toLocaleDateString()}` : `ID ${doc.id}`}
            {url ? ' · tap preview to open' : ' · no file link found'}
          </Text>
        </View>
      </View>

      {state === 'rejected' && !!doc.rejection_reason && (
        <Text style={[styles.muted, { color: colors.error }]}>Rejected: {doc.rejection_reason}</Text>
      )}

      {rejecting ? (
        <ReasonPanel
          title="Reject document"
          label="Reason (required)"
          placeholder="e.g. Photo is blurry — please re-upload"
          value={rejectReason}
          onChange={onRejectReason}
          confirmLabel="Reject"
          danger
          loading={thisBusy}
          onConfirm={onConfirmReject}
          onCancel={onCancelReject}
          colors={colors}
        />
      ) : (
        <View style={styles.buttonRow}>
          <ActionBtn
            label={state === 'approved' ? 'Approved' : 'Approve'}
            icon="checkmark-outline"
            tone="success"
            onPress={onApprove}
            loading={thisBusy}
            disabled={!!busy || state === 'approved'}
            colors={colors}
          />
          <ActionBtn
            label={state === 'rejected' ? 'Rejected' : 'Reject'}
            icon="close-outline"
            tone="danger"
            onPress={onStartReject}
            disabled={!!busy || state === 'rejected'}
            colors={colors}
          />
        </View>
      )}
    </View>
  );
}

/** Fallback when the documents list can't be loaded: review by raw document ID. */
function ManualReviewCard({
  disabled, onReview, colors,
}: {
  disabled: boolean;
  onReview: (id: number, status: DocumentReviewStatus, reason: string) => Promise<boolean>;
  colors: Colors;
}) {
  const [idText, setIdText] = useState('');
  const [reason, setReason] = useState('');
  const idValid = /^\d+$/.test(idText.trim());

  return (
    <View style={[styles.docCard, { backgroundColor: colors.surfaceContainer, borderColor: colors.borderSubtle }]}>
      <Text style={[styles.docTitle, { color: colors.onSurface }]}>Review by document ID</Text>
      <TextInput
        style={inputStyle(colors)}
        placeholder="Document ID"
        placeholderTextColor={colors.onSurfaceVariant + '80'}
        keyboardType="number-pad"
        value={idText}
        onChangeText={setIdText}
      />
      <TextInput
        style={inputStyle(colors)}
        placeholder="Rejection reason (needed to reject)"
        placeholderTextColor={colors.onSurfaceVariant + '80'}
        value={reason}
        onChangeText={setReason}
      />
      <View style={styles.buttonRow}>
        <ActionBtn
          label="Approve"
          icon="checkmark-outline"
          tone="success"
          disabled={disabled || !idValid}
          onPress={() => onReview(Number(idText.trim()), 'approved', '')}
          colors={colors}
        />
        <ActionBtn
          label="Reject"
          icon="close-outline"
          tone="danger"
          disabled={disabled || !idValid}
          onPress={() => onReview(Number(idText.trim()), 'rejected', reason)}
          colors={colors}
        />
      </View>
    </View>
  );
}

function ReasonPanel({
  title, label, placeholder, value, onChange, confirmLabel, danger, loading, onConfirm, onCancel, colors,
}: {
  title: string;
  label: string;
  placeholder: string;
  value: string;
  onChange: (v: string) => void;
  confirmLabel: string;
  danger?: boolean;
  loading: boolean;
  onConfirm: () => void;
  onCancel: () => void;
  colors: Colors;
}) {
  return (
    <View style={[styles.reasonPanel, { backgroundColor: colors.surface, borderColor: colors.borderSubtle }]}>
      <Text style={[styles.docTitle, { color: colors.onSurface }]}>{title}</Text>
      <Text style={[styles.tiny, { color: colors.onSurfaceVariant }]}>{label}</Text>
      <TextInput
        style={[inputStyle(colors), { minHeight: 72, textAlignVertical: 'top' }]}
        placeholder={placeholder}
        placeholderTextColor={colors.onSurfaceVariant + '80'}
        value={value}
        onChangeText={onChange}
        multiline
        editable={!loading}
        autoFocus
      />
      <View style={styles.buttonRow}>
        <ActionBtn label="Cancel" tone="neutral" onPress={onCancel} disabled={loading} colors={colors} />
        <ActionBtn label={confirmLabel} tone={danger ? 'dangerSolid' : 'primary'} onPress={onConfirm} loading={loading} disabled={loading} colors={colors} />
      </View>
    </View>
  );
}

type Tone = 'primary' | 'success' | 'danger' | 'dangerSolid' | 'neutral';

function ActionBtn({
  label, icon, tone, onPress, loading, disabled, colors,
}: {
  label: string;
  icon?: keyof typeof Ionicons.glyphMap;
  tone: Tone;
  onPress: () => void;
  loading?: boolean;
  disabled?: boolean;
  colors: Colors;
}) {
  const solid = tone === 'primary' || tone === 'dangerSolid';
  const base = tone === 'primary' ? colors.primaryContainer : tone === 'dangerSolid' || tone === 'danger' ? colors.error : tone === 'success' ? colors.success : colors.onSurface;
  const bg = tone === 'primary' ? colors.primaryContainer : tone === 'dangerSolid' ? colors.error : 'transparent';
  const fg = tone === 'primary' ? colors.onPrimaryContainer : tone === 'dangerSolid' ? '#FFFFFF' : base;

  return (
    <Pressable
      onPress={onPress}
      disabled={disabled || loading}
      style={[
        styles.actionBtn,
        { backgroundColor: bg, borderColor: solid ? bg : withAlpha(base, '66'), opacity: disabled ? 0.4 : 1 },
      ]}
    >
      {loading ? (
        <ActivityIndicator size="small" color={fg} />
      ) : (
        <>
          {!!icon && <Ionicons name={icon} size={16} color={fg} />}
          <Text style={[styles.actionBtnText, { color: fg }]}>{label}</Text>
        </>
      )}
    </Pressable>
  );
}

function Pill({ label, color }: { label: string; color: string }) {
  return (
    <View style={[styles.pill, { backgroundColor: withAlpha(color, '26') }]}>
      <Text style={[styles.pillText, { color }]}>{label}</Text>
    </View>
  );
}

function Fact({ value, label, colors }: { value: string; label: string; colors: Colors }) {
  return (
    <View style={styles.fact}>
      <Text style={[styles.factValue, { color: colors.onSurface }]} numberOfLines={1}>{value}</Text>
      <Text style={[styles.tiny, { color: colors.onSurfaceVariant }]}>{label}</Text>
    </View>
  );
}

function SectionTitle({ title, meta, colors }: { title: string; meta?: string; colors: Colors }) {
  return (
    <View style={styles.sectionRow}>
      <Text style={[styles.sectionTitle, { color: colors.onSurface }]}>{title}</Text>
      {!!meta && <Text style={[styles.tiny, { color: colors.onSurfaceVariant }]}>{meta}</Text>}
    </View>
  );
}

function BannerBox({ banner, colors }: { banner: Banner; colors: Colors }) {
  const color = banner.kind === 'success' ? colors.success : colors.error;
  return (
    <View style={[styles.banner, { backgroundColor: withAlpha(color, '1F'), borderColor: withAlpha(color, '66') }]}>
      <Ionicons name={banner.kind === 'success' ? 'checkmark-circle' : 'alert-circle'} size={16} color={color} />
      <Text style={[styles.bannerText, { color: colors.onSurface }]}>{banner.text}</Text>
    </View>
  );
}

const inputStyle = (colors: Colors) => ({
  fontFamily: FontFamily.body,
  fontSize: 14,
  color: colors.onSurface,
  backgroundColor: colors.surface,
  borderWidth: 1,
  borderColor: colors.borderSubtle,
  borderRadius: Radius.md,
  paddingHorizontal: Spacing.sm,
  paddingVertical: Spacing.sm,
});

const styles = StyleSheet.create({
  sheet: { flex: 1 },
  sheetHeader: {
    flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: Spacing.sm,
    paddingHorizontal: Spacing.gutter, paddingVertical: Spacing.md, borderBottomWidth: StyleSheet.hairlineWidth,
  },
  sheetTitle: { flex: 1, fontFamily: FontFamily.heading, fontSize: 20, fontWeight: '700', letterSpacing: -0.3 },
  closeBtn: { width: 32, height: 32, borderRadius: 16, alignItems: 'center', justifyContent: 'center' },
  content: { padding: Spacing.gutter, gap: Spacing.sm, paddingBottom: Spacing.xl * 2 },

  muted: { fontFamily: FontFamily.body, fontSize: 13, lineHeight: 18 },
  tiny: { fontFamily: FontFamily.body, fontSize: 11 },
  link: { fontFamily: FontFamily.body, fontSize: 13, fontWeight: '700' },

  pillRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 6 },
  pill: { paddingHorizontal: Spacing.sm, paddingVertical: 3, borderRadius: Radius.full, alignSelf: 'flex-start' },
  pillText: { fontFamily: FontFamily.body, fontSize: 11, fontWeight: '700' },

  factsRow: { flexDirection: 'row', borderTopWidth: StyleSheet.hairlineWidth, borderBottomWidth: StyleSheet.hairlineWidth, paddingVertical: Spacing.sm },
  fact: { flex: 1, gap: 2 },
  factValue: { fontFamily: FontFamily.heading, fontSize: 16, fontWeight: '700' },

  banner: { flexDirection: 'row', alignItems: 'center', gap: 8, borderWidth: 1, borderRadius: Radius.md, padding: Spacing.sm },
  bannerText: { flex: 1, fontFamily: FontFamily.body, fontSize: 13 },

  sectionRow: { flexDirection: 'row', alignItems: 'baseline', justifyContent: 'space-between', marginTop: Spacing.md },
  sectionTitle: { fontFamily: FontFamily.heading, fontSize: 16, fontWeight: '700' },

  buttonRow: { flexDirection: 'row', flexWrap: 'wrap', gap: Spacing.sm },
  actionBtn: {
    flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 6,
    borderWidth: 1, borderRadius: Radius.full, paddingHorizontal: Spacing.md, paddingVertical: 9, minWidth: 92,
  },
  actionBtnText: { fontFamily: FontFamily.body, fontSize: 13, fontWeight: '700' },

  reasonPanel: { borderWidth: 1, borderRadius: Radius.md, padding: Spacing.sm, gap: Spacing.xs },

  docCard: { borderWidth: 1, borderRadius: Radius.lg, padding: Spacing.sm, gap: Spacing.sm },
  docTop: { flexDirection: 'row', gap: Spacing.sm },
  thumb: { width: 72, height: 72, borderRadius: Radius.md, overflow: 'hidden', alignItems: 'center', justifyContent: 'center' },
  thumbImage: { width: '100%', height: '100%' },
  docInfo: { flex: 1, gap: 4, justifyContent: 'center' },
  docTitle: { fontFamily: FontFamily.body, fontSize: 14, fontWeight: '700' },
});