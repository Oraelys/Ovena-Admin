/**
 * types/notifications.ts
 *
 * Client-side representation of admin/branch/driver notifications
 * arriving over the shared admin WS (AdminOrdersWebSocketContext).
 *
 * ⚠️ None of the three source message types carry a confirmed id or event
 * timestamp of their own — admin_notification has a confirmed `event`
 * field (see ADMIN_NOTIFICATION_LABEL below, sourced from the WS doc's
 * table) but everything else about its payload, and the ENTIRE shape of
 * branch_notification/driver_notification, is unconfirmed. `id` and
 * `timestamp` below are both generated client-side at receipt time, not
 * read from the payload.
 */

export type NotificationSource = 'admin' | 'branch' | 'driver';

export interface AppNotification {
  id: string; // client-generated, receipt order — not a server id
  source: NotificationSource;
  title: string;
  message: string;
  raw: any; // original payload, kept for debugging / future shape confirmation
  timestamp: string; // ISO — client receipt time, NOT a confirmed event time from the payload
  read: boolean;
}

// Human labels for admin_notification's `event` field, straight from the
// WS doc's "Meaning" column. Anything not in this map falls back to the
// raw event string — new event types the backend adds later will still
// show up, just unlabeled until added here.
export const ADMIN_NOTIFICATION_LABEL: Record<string, string> = {
  order_created: 'New order placed',
  order_cancelled: 'Order cancelled',
  driver_matching_exhausted: 'No drivers found — needs manual assignment',
  driver_acceptance_timeout: 'Driver acceptance timed out — retrying',
  driver_pickup_delayed: 'Driver pickup running late',
  payment_timeout_sweep: 'Payment timeout sweep ran',
  driver_assigned: 'Driver manually assigned',
  status_override: 'Order status manually overridden',
};

/**
 * types/notifications.ts
 *
 *   POST /api/admin/notifications/send/
 *
 * One endpoint for bulk AND individual sends. The documented example body
 * carries every field; they're all alternatives rather than all required:
 *
 *   recipients:  user_id | user_ids      — specific users
 *                audience | audiences    — whole groups
 *   content:     notification_type, title, body
 *                payload_json            — a JSON *string* of extra data
 *   delivery:    push                    — send as a device push
 *
 * The app sends ONE form of each pair (a single value when there's one
 * target, an array when several) — never both. See utils/notifications.ts.
 *
 * ⚠️ UNVERIFIED: the request shape is from the example body; the RESPONSE
 * shape wasn't provided, so it's typed loosely and logged.
 *
 * (types/ops.ts has an older, narrower NotificationAudience — everyone /
 * customers / restaurants / riders — used by the mock; unrelated to these.)
 */

export type PushAudience =
  | 'all'
  | 'customers'
  | 'drivers'
  | 'businesses'
  | 'business_admins'
  | 'business_staff'
  | 'admins';

export interface SendNotificationBody {
  user_id?: number;
  user_ids?: number[];
  audience?: PushAudience;
  audiences?: PushAudience[];
  /** Only "system" is known from the example. */
  notification_type: string;
  title: string;
  body: string;
  /** A JSON-encoded string, e.g. '{"screen":"orders"}'. */
  payload_json?: string;
  push: boolean;
}

/** Response shape not documented — treat as an opaque object. */
export type SendNotificationResponse = Record<string, unknown> & {
  detail?: string;
  message?: string;
};