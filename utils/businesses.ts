/**
 * utils/businesses.ts
 *
 * Pure helpers for the business list / detail screens and the status popup.
 */

import { BusinessStatusAction, ManagedBusiness } from '@/types/businessManagement';

/** "restaurant" / "RESTAURANT" → "Restaurant" (real data mixes casings). */
export function businessTypeLabel(type: string | null | undefined): string {
  const t = (type ?? '').trim();
  if (!t) return 'Business';
  return t.charAt(0).toUpperCase() + t.slice(1).toLowerCase();
}

export function businessInitial(b: Pick<ManagedBusiness, 'business_name'>): string {
  return (b.business_name ?? '').trim().charAt(0).toUpperCase() || '#';
}

export function formatDate(iso: string | null | undefined): string {
  if (!iso) return '—';
  const d = new Date(iso);
  return Number.isNaN(d.getTime()) ? '—' : d.toLocaleDateString();
}

export function branchesLabel(n: number | null | undefined): string {
  const count = n ?? 0;
  return `${count} ${count === 1 ? 'branch' : 'branches'}`;
}

/** Commission arrives as a number on GET (10) but as a string on POST ("55"). */
export function formatCommission(rate: number | string | null | undefined): string {
  if (rate === null || rate === undefined || rate === '') return '—';
  const n = Number(rate);
  return Number.isFinite(n) ? `${n}%` : '—';
}

/** Client-side rule for the commission input: 0–100, at most 2 decimals. */
export function parseCommissionInput(text: string): { ok: true; value: string } | { ok: false } {
  const t = text.trim();
  if (!/^\d+(\.\d{1,2})?$/.test(t)) return { ok: false };
  const n = Number(t);
  if (!(n >= 0 && n <= 100)) return { ok: false };
  return { ok: true, value: String(n) }; // "55", "12.5" — no trailing zeros
}

// ── status actions ──────────────────────────────────────────────────────────
// The list exposes no current status, so the popup offers every action. A
// reason is required for the two that take something away (suspend, hide) —
// a client-side rule; the server has the final say.

export interface StatusActionMeta {
  key: BusinessStatusAction;
  label: string;
  description: string;
  group: 'Approval' | 'Account' | 'Visibility' | 'Promotion';
  reasonRequired: boolean;
  danger?: boolean;
}

export const BUSINESS_STATUS_ACTIONS: StatusActionMeta[] = [
  { key: 'approve',   label: 'Approve',   description: 'Approve this business.',            group: 'Approval',   reasonRequired: false },
  { key: 'suspend',   label: 'Suspend',   description: 'Suspend this business.',            group: 'Account',    reasonRequired: true,  danger: true },
  { key: 'activate',  label: 'Activate',  description: 'Activate this business.',           group: 'Account',    reasonRequired: false },
  { key: 'hide',      label: 'Hide',      description: 'Hide this business.',               group: 'Visibility', reasonRequired: true,  danger: true },
  { key: 'unhide',    label: 'Unhide',    description: 'Unhide this business.',             group: 'Visibility', reasonRequired: false },
  { key: 'feature',   label: 'Feature',   description: 'Mark this business as featured.',   group: 'Promotion',  reasonRequired: false },
  { key: 'unfeature', label: 'Unfeature', description: 'Remove the featured mark.',         group: 'Promotion',  reasonRequired: false },
];

export const statusActionMeta = (key: BusinessStatusAction): StatusActionMeta =>
  BUSINESS_STATUS_ACTIONS.find((a) => a.key === key)!;