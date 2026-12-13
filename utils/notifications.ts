/**
 * utils/notifications.ts
 *
 * Pure logic behind the Send Notification screen — kept out of the
 * component so it can be tested on its own.
 *
 *   toggleAudience()   — multi-select with "All users" exclusive
 *   parseUserIds()     — "12, 15 20\n33" → [12, 15, 20, 33] (+ bad tokens)
 *   validatePayload()  — optional JSON data payload → compact string
 *   buildSendBody()    — validates everything and builds the request body,
 *                        choosing ONE of audience / audiences and ONE of
 *                        user_id / user_ids
 *   recipientSummary() — "All users", "Customers, Drivers", "3 users"
 */

import { PushAudience, SendNotificationBody } from '@/types/notifications';

/** Only "system" is documented; the type isn't exposed in the UI until the
 *  other allowed values are known. */
export const DEFAULT_NOTIFICATION_TYPE = 'system';

export const AUDIENCE_LABEL: Record<PushAudience, string> = {
  all: 'All users',
  customers: 'Customers',
  drivers: 'Drivers',
  businesses: 'Businesses',
  business_admins: 'Business admins',
  business_staff: 'Business staff',
  admins: 'Admins',
};

export const AUDIENCE_ORDER: PushAudience[] = [
  'all', 'customers', 'drivers', 'businesses', 'business_admins', 'business_staff', 'admins',
];

export type RecipientMode = 'audience' | 'users';

// ── audiences ───────────────────────────────────────────────────────────────

/** "All users" already includes everyone, so it excludes the rest (and vice versa). */
export function toggleAudience(selected: PushAudience[], key: PushAudience): PushAudience[] {
  if (key === 'all') return selected.includes('all') ? [] : ['all'];
  const withoutAll = selected.filter((a) => a !== 'all');
  return withoutAll.includes(key) ? withoutAll.filter((a) => a !== key) : [...withoutAll, key];
}

// ── user ids ────────────────────────────────────────────────────────────────

export function parseUserIds(text: string): { ids: number[]; invalid: string[] } {
  const ids: number[] = [];
  const invalid: string[] = [];
  for (const token of text.split(/[\s,;]+/).filter(Boolean)) {
    const n = Number(token);
    if (/^\d+$/.test(token) && Number.isSafeInteger(n) && n > 0) {
      if (!ids.includes(n)) ids.push(n);
    } else {
      invalid.push(token);
    }
  }
  return { ids, invalid };
}

// ── payload ─────────────────────────────────────────────────────────────────

/** Empty → fine, no payload. Otherwise must be a JSON object; returned compact. */
export function validatePayload(text: string): { ok: true; value?: string } | { ok: false; error: string } {
  const t = text.trim();
  if (!t) return { ok: true };
  let parsed: unknown;
  try {
    parsed = JSON.parse(t);
  } catch {
    return { ok: false, error: 'Not valid JSON.' };
  }
  if (parsed === null || typeof parsed !== 'object' || Array.isArray(parsed)) {
    return { ok: false, error: 'The payload must be a JSON object, e.g. {"screen":"orders"}.' };
  }
  return { ok: true, value: JSON.stringify(parsed) };
}

// ── body ────────────────────────────────────────────────────────────────────

export interface SendInput {
  mode: RecipientMode;
  audiences: PushAudience[];
  userIds: number[];
  title: string;
  body: string;
  payloadText: string;
  push: boolean;
  notificationType?: string;
}

export function recipientSummary(input: Pick<SendInput, 'mode' | 'audiences' | 'userIds'>): string {
  if (input.mode === 'users') {
    const n = input.userIds.length;
    return `${n} user${n === 1 ? '' : 's'}`;
  }
  return input.audiences.map((a) => AUDIENCE_LABEL[a]).join(', ');
}

export function buildSendBody(
  input: SendInput,
): { ok: true; body: SendNotificationBody } | { ok: false; error: string } {
  const title = input.title.trim();
  const body = input.body.trim();

  if (input.mode === 'audience' && input.audiences.length === 0) {
    return { ok: false, error: 'Pick at least one audience.' };
  }
  if (input.mode === 'users' && input.userIds.length === 0) {
    return { ok: false, error: 'Add at least one user.' };
  }
  if (!title) return { ok: false, error: 'Enter a title.' };
  if (!body) return { ok: false, error: 'Enter a message.' };

  const payload = validatePayload(input.payloadText);
  if (!payload.ok) return { ok: false, error: `Data payload: ${payload.error}` };

  const out: SendNotificationBody = {
    notification_type: input.notificationType ?? DEFAULT_NOTIFICATION_TYPE,
    title,
    body,
    push: input.push,
  };

  // ONE form of each recipient pair — single value for one target, array for several.
  if (input.mode === 'audience') {
    if (input.audiences.length === 1) out.audience = input.audiences[0];
    else out.audiences = input.audiences;
  } else if (input.userIds.length === 1) {
    out.user_id = input.userIds[0];
  } else {
    out.user_ids = input.userIds;
  }

  if (payload.value) out.payload_json = payload.value;
  return { ok: true, body: out };
}