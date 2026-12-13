/**
 * utils/settingsForm.ts
 *
 * Pure logic behind the Settings screen — kept out of the component so it
 * can be tested on its own.
 *
 * The screen keeps the SERVER values and a separate `edits` map holding only
 * what the admin has typed. A field shows `edits[key] ?? server value`, so a
 * background refresh updates every field the admin hasn't touched without
 * clobbering their edits. Numeric edits are kept as TEXT while typing —
 * parsing on every keystroke would eat a trailing "." ("4." → 4) and turn an
 * emptied field into 0.
 *
 *   isEdited()   — an edit that actually differs from the server value
 *                  (typing the same number back is not a change)
 *   buildPatch() — validates the edits and returns ONLY the changed fields,
 *                  in the types the API uses (money as "600.00" strings,
 *                  percentages / km as numbers), plus per-field errors
 *   describeChanges() — "Service fee: 4% → 5%" lines for the confirm dialog
 */

import { AdminSettings, AdminSettingsPatch } from '@/types/adminSettings';

export type NumericKey =
  | 'service_fee_percent'
  | 'delivery_base_fee_ngn'
  | 'restaurant_commission_percent'
  | 'referral_reward_ngn'
  | 'minimum_order_ngn'
  | 'delivery_radius_km';

export type FieldKind = 'percent' | 'money' | 'distance';

export interface FieldConfig {
  key: NumericKey;
  label: string;
  kind: FieldKind;
  prefix?: string;
  suffix?: string;
  hint?: string;
  section: 'fees' | 'rules';
}

export const FIELDS: FieldConfig[] = [
  { key: 'service_fee_percent', label: 'Service fee', kind: 'percent', suffix: '%', hint: 'Charged to customers, as a percentage.', section: 'fees' },
  { key: 'delivery_base_fee_ngn', label: 'Delivery base fee', kind: 'money', prefix: '₦', section: 'fees' },
  { key: 'restaurant_commission_percent', label: 'Restaurant commission', kind: 'percent', suffix: '%', hint: 'Platform default — a restaurant can have its own rate.', section: 'fees' },
  { key: 'referral_reward_ngn', label: 'Referral reward', kind: 'money', prefix: '₦', hint: 'A fixed amount per referral, not a percentage.', section: 'fees' },
  { key: 'minimum_order_ngn', label: 'Minimum order', kind: 'money', prefix: '₦', section: 'rules' },
  { key: 'delivery_radius_km', label: 'Delivery radius', kind: 'distance', suffix: 'km', section: 'rules' },
];

export const fieldConfig = (key: NumericKey): FieldConfig => FIELDS.find((f) => f.key === key)!;

/** Numeric text edits + the maintenance switch. */
export type Edits = Partial<Record<NumericKey, string>> & { maintenance_mode?: boolean };

const DECIMAL = /^\d+(\.\d{1,2})?$/;

/** Keep digits and a single dot while typing. */
export function sanitizeNumberInput(text: string): string {
  const cleaned = text.replace(/[^0-9.]/g, '');
  const [head, ...rest] = cleaned.split('.');
  return rest.length ? `${head}.${rest.join('')}` : head;
}

/** The server value as editable text ("500.00" stays "500.00"; 4 → "4"). */
export function serverText(settings: AdminSettings, key: NumericKey): string {
  return String(settings[key] ?? '');
}

export function validateField(cfg: FieldConfig, text: string): string | null {
  const t = text.trim();
  if (!t) return 'Required';
  if (!DECIMAL.test(t)) return 'Use a number with up to 2 decimal places';
  const n = Number(t);
  if (cfg.kind === 'percent' && n > 100) return 'Must be between 0 and 100';
  if (cfg.kind === 'distance' && n <= 0) return 'Must be greater than 0';
  return null;
}

/** True when the edit differs from the server value (an empty / invalid edit counts as a change). */
export function isEdited(settings: AdminSettings, cfg: FieldConfig, edits: Edits): boolean {
  const e = edits[cfg.key];
  if (e === undefined) return false;
  const t = e.trim();
  const n = Number(t);
  return !(t !== '' && Number.isFinite(n) && n === Number(settings[cfg.key]));
}

export function isMaintenanceEdited(settings: AdminSettings, edits: Edits): boolean {
  return edits.maintenance_mode !== undefined && edits.maintenance_mode !== settings.maintenance_mode;
}

export function countChanges(settings: AdminSettings, edits: Edits): number {
  return FIELDS.filter((f) => isEdited(settings, f, edits)).length + (isMaintenanceEdited(settings, edits) ? 1 : 0);
}

export function buildPatch(
  settings: AdminSettings,
  edits: Edits,
): { patch: AdminSettingsPatch; errors: Partial<Record<NumericKey, string>> } {
  const patch: Record<string, unknown> = {};
  const errors: Partial<Record<NumericKey, string>> = {};

  for (const cfg of FIELDS) {
    if (!isEdited(settings, cfg, edits)) continue;
    const text = (edits[cfg.key] ?? '').trim();
    const error = validateField(cfg, text);
    if (error) {
      errors[cfg.key] = error;
      continue;
    }
    patch[cfg.key] = cfg.kind === 'money' ? Number(text).toFixed(2) : Number(text);
  }

  if (isMaintenanceEdited(settings, edits)) patch.maintenance_mode = edits.maintenance_mode;

  return { patch: patch as AdminSettingsPatch, errors };
}

function display(cfg: FieldConfig, value: unknown): string {
  return `${cfg.prefix ?? ''}${value}${cfg.suffix ?? ''}`;
}

/** Human lines for the confirm dialog, e.g. "Service fee: 4% → 5%". */
export function describeChanges(settings: AdminSettings, patch: AdminSettingsPatch): string[] {
  const lines: string[] = [];
  for (const cfg of FIELDS) {
    if (patch[cfg.key] === undefined) continue;
    lines.push(`${cfg.label}: ${display(cfg, settings[cfg.key])} → ${display(cfg, patch[cfg.key])}`);
  }
  if (patch.maintenance_mode !== undefined) {
    lines.push(`Maintenance mode: ${settings.maintenance_mode ? 'On' : 'Off'} → ${patch.maintenance_mode ? 'On' : 'Off'}`);
  }
  return lines;
}

/** Merge an `updated` echo into settings, ignoring unknown keys. */
export function mergeUpdated(settings: AdminSettings, updated: unknown): AdminSettings {
  if (!updated || typeof updated !== 'object') return settings;
  const next = { ...settings } as Record<string, unknown>;
  for (const key of [...FIELDS.map((f) => f.key as string), 'maintenance_mode']) {
    const v = (updated as Record<string, unknown>)[key];
    if (v !== undefined) next[key] = v;
  }
  return next as unknown as AdminSettings;
}