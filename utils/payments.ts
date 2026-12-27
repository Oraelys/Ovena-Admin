/**
 * utils/payments.ts
 *
 * Small helpers for the multi-gateway payment screens (Finance → Payment
 * gateways, Finance → Withdrawals).
 */

import { Withdrawal } from '@/types/appData';
import { fmtDate } from '@/utils/enforcement';

/** "korapay" → "Korapay". Unknown / empty providers stay readable. */
export function providerLabel(provider: string | null | undefined): string {
  if (!provider) return '—';
  const p = provider.trim();
  return p ? p.charAt(0).toUpperCase() + p.slice(1).toLowerCase() : '—';
}

/**
 * Whether the signed-in admin may CHANGE payment routing. The PATCH is
 * OWNER / ADMIN only; the server is the real gate, this just avoids showing
 * controls that can only fail. Unknown role labels (the login fallback says
 * "Administrator") are given the benefit of the doubt.
 */
export function canChangePaymentRouting(role: string | null | undefined): boolean {
  const r = (role ?? '').trim().toLowerCase();
  if (!r) return true;
  if (r === 'owner' || r.startsWith('admin')) return true;
  if (['supervisor', 'operations', 'finance', 'manager', 'support'].some((x) => r.includes(x))) return false;
  return true;
}

// ── withdrawals ─────────────────────────────────────────────────────────────

/** The gateway a withdrawal went through. Older rows have no `provider`; if
 *  they carry Paystack references they're Paystack ones. */
export function withdrawalProvider(w: Withdrawal): string | null {
  if (w.provider) return w.provider;
  if (w.paystack_transfer_code || w.paystack_transfer_ref || w.paystack_recipient_code) return 'paystack';
  return null;
}

/** Gateway-neutral transfer reference (Korapay or Paystack). */
export function withdrawalTransferRef(w: Withdrawal): string | null {
  return w.provider_transfer_ref || w.paystack_transfer_ref || null;
}

export function withdrawalTransferCode(w: Withdrawal): string | null {
  return w.provider_transfer_code || w.paystack_transfer_code || null;
}

// ── formatting ──────────────────────────────────────────────────────────────

/** "485000.00" → "₦485,000.00". "—" for missing / invalid. */
export function formatNgn(value: string | number | null | undefined): string {
  if (value === null || value === undefined || value === '') return '—';
  const n = Number(value);
  if (Number.isNaN(n)) return '—';
  const [whole, dec] = Math.abs(n).toFixed(2).split('.');
  return `${n < 0 ? '-' : ''}₦${whole.replace(/\B(?=(\d{3})+(?!\d))/g, ',')}.${dec}`;
}

/** "21 Dec 2026, 14:05" — "" for missing / invalid. */
export function fmtDateTime(iso: unknown): string {
  const day = fmtDate(iso);
  if (!day || typeof iso !== 'string') return '';
  const d = new Date(iso);
  const hh = String(d.getHours()).padStart(2, '0');
  const mm = String(d.getMinutes()).padStart(2, '0');
  return `${day}, ${hh}:${mm}`;
}
