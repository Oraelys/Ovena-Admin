/**
 * utils/enforcement.ts
 *
 * Tolerant accessors for the enforcement rows. The real GET shapes aren't
 * confirmed yet (see types/enforcement.ts), so every helper tries the likely
 * spellings and falls back to a sensible default instead of throwing —
 * a wrong guess here makes a pill read slightly off, never crashes a screen.
 */

import {
  Appeal,
  BanCluster,
  Penalty,
  RelatedRef,
  Suspension,
} from '@/types/enforcement';

type Row = Record<string, unknown>;

function relatedId(ref: RelatedRef | null | undefined): number | null {
  if (ref === null || ref === undefined) return null;
  if (typeof ref === 'object') {
    const n = Number(ref.id);
    return Number.isFinite(n) ? n : null;
  }
  const n = Number(ref);
  return Number.isFinite(n) ? n : null;
}

export function userIdOf(r: Penalty | Suspension | Appeal): number | null {
  const row = r as Row;
  const direct = Number(row.user_id);
  if (row.user_id !== undefined && row.user_id !== null && Number.isFinite(direct)) return direct;
  return relatedId(row.user as RelatedRef | null | undefined);
}

export function businessIdOf(r: Penalty | Suspension): number | null {
  const row = r as Row;
  const direct = Number(row.business_id);
  if (row.business_id !== undefined && row.business_id !== null && Number.isFinite(direct)) return direct;
  return relatedId(row.business as RelatedRef | null | undefined);
}

/** First boolean found among the given keys, else undefined. */
function firstBool(row: Row, keys: string[]): boolean | undefined {
  for (const k of keys) if (typeof row[k] === 'boolean') return row[k] as boolean;
  return undefined;
}

function statusOf(row: Row): string {
  return String(row.status ?? '').toLowerCase();
}

export function isPenaltyActive(p: Penalty): boolean {
  const row = p as Row;
  const flag = firstBool(row, ['is_active', 'active']);
  if (flag !== undefined) return flag;
  if (row.voided_at || row.voided === true) return false;
  const s = statusOf(row);
  if (s) return s === 'active';
  return true;
}

export function isSuspensionActive(s: Suspension): boolean {
  const row = s as Row;
  const flag = firstBool(row, ['is_active', 'active']);
  if (flag !== undefined) return flag;
  if (row.lifted_at) return false;
  const st = statusOf(row);
  if (st) return st === 'active';
  return true;
}

export function isClusterActive(c: BanCluster): boolean {
  const row = c as Row;
  const flag = firstBool(row, ['is_active', 'active']);
  if (flag !== undefined) return flag;
  if (row.lifted_at) return false;
  const st = statusOf(row);
  if (st) return st === 'active';
  return true;
}

export function appealStatus(a: Appeal): string {
  return statusOf(a as Row);
}

/** Pending unless the backend says otherwise. */
export function isAppealPending(a: Appeal): boolean {
  const s = appealStatus(a);
  return s === '' || s === 'pending';
}

// ── dates ───────────────────────────────────────────────────────────────────

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

/** "2026-12-21T10:20:06Z" → "21 Dec 2026". "" for missing / invalid. */
export function fmtDate(iso: unknown): string {
  if (typeof iso !== 'string' || !iso) return '';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '';
  return `${d.getDate()} ${MONTHS[d.getMonth()]} ${d.getFullYear()}`;
}

/** ISO timestamp `days` days from now (rounded down to a whole number ≥ 1). */
export function isoDaysFromNow(days: number): string {
  const d = new Date(Date.now() + Math.max(1, Math.floor(days)) * 86_400_000);
  return d.toISOString();
}

// ── form parsing ────────────────────────────────────────────────────────────

/** "a, b\nc" → ["a","b","c"] (trimmed, empty and duplicate entries dropped). */
export function splitList(text: string): string[] {
  const out: string[] = [];
  text.split(/[\n,;]+/).forEach((part) => {
    const v = part.trim();
    if (v && !out.includes(v)) out.push(v);
  });
  return out;
}

/** Positive integer from a text field, or null. */
export function toPositiveInt(text: string): number | null {
  const n = Number(text.trim());
  return Number.isInteger(n) && n > 0 ? n : null;
}

// ── generic record display (for rows whose shape we don't know yet) ─────────

/** Compact text for any value, for the key/value detail sheet. */
export function displayValue(value: unknown): string {
  if (value === null || value === undefined || value === '') return '—';
  if (typeof value === 'boolean') return value ? 'Yes' : 'No';
  if (typeof value === 'string' || typeof value === 'number') return String(value);
  try {
    const text = JSON.stringify(value, null, 2);
    return text.length > 600 ? `${text.slice(0, 600)}…` : text;
  } catch {
    return String(value);
  }
}

/** Best-effort one-line summary of a related user / business. */
export function refLabel(ref: unknown, fallbackId: number | null, prefix: string): string {
  if (ref && typeof ref === 'object') {
    const r = ref as Row;
    const name = r.business_name ?? r.name ?? r.email ?? r.phone_number;
    if (typeof name === 'string' && name) return name;
  }
  return fallbackId !== null ? `${prefix} #${fallbackId}` : '';
}
