/**
 * utils/adminSocket.ts
 *
 * Pure helpers for frames arriving on /ws/admin/orders/ — kept separate from
 * the hook so they can be tested on their own.
 *
 * The WebSocket doc lists the UNPROMPTED frames as:
 *   order.update · branch_notification · driver_notification · admin_notification
 * (admin_notification carries an `event` field: order_created, order_cancelled,
 * driver_matching_exhausted, driver_acceptance_timeout, driver_pickup_delayed,
 * payment_timeout_sweep, driver_assigned, status_override.)
 *
 * Nothing about the PAYLOAD shapes is documented, so every extractor here is
 * defensive: it looks in the likely places and returns null / false rather
 * than throwing.
 */

/**
 * Canonical form of a frame type, so naming drift never drops a message:
 *   "order.update" | "order_update" | "orderUpdate" | "Order-Update" → "order_update"
 */
export function normalizeSocketType(rawType: unknown): string {
  if (typeof rawType !== 'string') return '';
  return rawType
    .trim()
    .replace(/([a-z0-9])([A-Z])/g, '$1_$2')
    .replace(/[.\-\s/:]+/g, '_')
    .toLowerCase();
}

/** Types the hook routes explicitly. Everything else is "unmatched". */
export const KNOWN_SOCKET_TYPES = new Set([
  'dashboard',
  'failure_points',
  'order_events',
  'assign_driver_result',
  'force_status_result',
  'order_update',
  'branch_notification',
  'driver_notification',
  'admin_notification',
  'ping',
  'pong',
]);

/** An unmatched type that still looks like a notification ("notification", "new_notification", …). */
export const looksLikeNotificationType = (type: string): boolean => type.includes('notification');

const isObject = (v: unknown): v is Record<string, any> => !!v && typeof v === 'object' && !Array.isArray(v);

/** `admin_notification` events that change what the dashboard counts show. */
export const DASHBOARD_EVENTS = new Set([
  'order_created',
  'order_cancelled',
  'driver_matching_exhausted',
  'payment_timeout_sweep',
  'driver_assigned',
  'status_override',
]);

const STATUS_KEYS = ['status', 'new_status', 'old_status', 'order_status'];
const LOCATION_KEYS = ['latitude', 'longitude', 'lat', 'lng', 'lon', 'location', 'driver_location', 'coordinates'];

/** True when an order.update looks like a pure driver-location tick (no status in it). */
export function isLocationOnlyUpdate(payload: unknown): boolean {
  if (!isObject(payload)) return false;
  const nested = isObject(payload.order) ? payload.order : null;
  const hasStatus =
    STATUS_KEYS.some((k) => k in payload) || (nested ? STATUS_KEYS.some((k) => k in nested) : false);
  const hasLocation = LOCATION_KEYS.some((k) => k in payload);
  return hasLocation && !hasStatus;
}

/**
 * Should receiving this frame trigger a dashboard refresh?
 *   order_update           — yes, unless it's just a location tick (those can
 *                            stream every few seconds)
 *   admin_notification     — only the events in DASHBOARD_EVENTS
 *   other *notification*   — same event check
 *   branch/driver_notification, everything else — no
 */
export function affectsDashboard(type: string, payload: unknown): boolean {
  if (type === 'order_update') return !isLocationOnlyUpdate(payload);
  if (type === 'branch_notification' || type === 'driver_notification') return false;
  if (looksLikeNotificationType(type)) {
    const event = isObject(payload) ? normalizeSocketType(payload.event) : '';
    return DASHBOARD_EVENTS.has(event);
  }
  return false;
}

function toOrderId(v: unknown): number | null {
  const n = typeof v === 'string' && /^\d+$/.test(v) ? Number(v) : v;
  return typeof n === 'number' && Number.isSafeInteger(n) && n > 0 ? n : null;
}

/** The order a frame is about, or null if it can't be told. (A bare `id` is NOT used — it could be an event id.) */
export function extractOrderId(payload: unknown): number | null {
  if (!isObject(payload)) return null;
  const order = payload.order;
  const candidates: unknown[] = [
    payload.order_id,
    payload.orderId,
    isObject(order) ? order.id : order,
    isObject(order) ? order.order_id : undefined,
    isObject(payload.data) ? payload.data.order_id : undefined,
    isObject(payload.data) && isObject(payload.data.order) ? payload.data.order.id : undefined,
    isObject(payload.metadata) ? payload.metadata.order_id : undefined,
  ];
  for (const c of candidates) {
    const id = toOrderId(c);
    if (id !== null) return id;
  }
  return null;
}