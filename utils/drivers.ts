/**
 * utils/drivers.ts
 *
 * Small pure helpers shared by the driver management list, hook and review
 * sheet.
 */

import { DriverDocument, ManagedDriver } from '@/types/driverManagement';

// ── identity ────────────────────────────────────────────────────────────────

export function driverName(d: ManagedDriver): string {
  return `${d.first_name ?? ''} ${d.last_name ?? ''}`.trim() || `Driver #${d.id}`;
}

export function driverInitials(d: ManagedDriver): string {
  const a = (d.first_name ?? '').trim().charAt(0);
  const b = (d.last_name ?? '').trim().charAt(0);
  return (a + b).toUpperCase() || '#';
}

/** "delivery_bag" → "Delivery Bag" */
export function humanize(value: string | null | undefined): string {
  if (!value) return '';
  return value.replace(/[_-]+/g, ' ').replace(/\b\w/g, (c) => c.toUpperCase());
}

// ── status flags (on `user`, with a fallback to the driver itself) ──────────

export const isApproved = (d: ManagedDriver): boolean => d.user?.is_approved ?? d.is_approved ?? false;
export const isActive = (d: ManagedDriver): boolean => d.user?.is_active ?? d.is_active ?? true;

export const needsReview = (d: ManagedDriver): boolean =>
  (d.pending_documents_count ?? 0) > 0 || (d.pending_onboarding_submissions_count ?? 0) > 0;

export function availabilityLabel(d: ManagedDriver): 'Online' | 'Busy' | 'Offline' {
  if (!d.is_online) return 'Offline';
  return d.is_available ? 'Online' : 'Busy';
}

/**
 * A patch that sets status flags wherever the driver keeps them, so
 * `patchDriver(id, flagsPatch(driver, { is_approved: true }))` works whether
 * the flags live on `user` or on the driver.
 */
export function flagsPatch(
  d: ManagedDriver,
  flags: { is_active?: boolean; is_approved?: boolean },
): Partial<ManagedDriver> {
  return d.user ? { user: { ...d.user, ...flags } } : flags;
}

/**
 * The one colour/meaning a driver row carries (its left edge):
 *   inactive → account switched off
 *   review   → has documents / applications waiting on an admin
 *   awaiting → not approved yet, nothing pending
 *   approved → approved and active
 */
export type DriverTone = 'inactive' | 'review' | 'awaiting' | 'approved';

export function driverTone(d: ManagedDriver): DriverTone {
  if (!isActive(d)) return 'inactive';
  if (needsReview(d)) return 'review';
  if (!isApproved(d)) return 'awaiting';
  return 'approved';
}

// ── documents ───────────────────────────────────────────────────────────────

export type DocumentState = 'pending' | 'approved' | 'rejected';

export function docState(doc: DriverDocument): DocumentState {
  const s = String(doc.status ?? '').toLowerCase();
  if (s.includes('approv')) return 'approved';
  if (s.includes('reject')) return 'rejected';
  return 'pending';
}

// The report doesn't say what the file/URL field is called, so look in the
// likely places first and then fall back to any http(s) string on the object.
const URL_KEYS = [
  'file', 'document', 'document_url', 'file_url', 'url',
  'image', 'image_url', 'photo', 'front_image', 'front', 'upload',
];

export function documentUrl(doc: DriverDocument): string | null {
  const isUrl = (v: unknown): v is string => typeof v === 'string' && /^https?:\/\//i.test(v);
  for (const key of URL_KEYS) {
    const v = doc[key];
    if (isUrl(v)) return v;
  }
  for (const v of Object.values(doc)) {
    if (isUrl(v)) return v;
  }
  return null;
}

export function isImageUrl(url: string): boolean {
  return /\.(jpe?g|png|webp|gif|heic)(\?|#|$)/i.test(url);
}