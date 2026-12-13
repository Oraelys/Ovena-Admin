/**
 * services/adminSocketBus.ts
 *
 * A tiny pub/sub for frames arriving on the admin WebSocket. The socket hook
 * publishes EVERY inbound frame here (before routing it to the context's
 * callbacks), so any screen or hook can react to unprompted frames —
 * order.update, admin_notification, … — without the context having to expose
 * them. See hooks/useOrderLiveUpdates for a consumer.
 *
 * `type` is the NORMALISED type (see normalizeSocketType) — "order_update",
 * never "order.update" — and `rawType` is exactly what the server sent.
 * `data` is `raw.data ?? raw`, the same payload the callbacks receive.
 *
 * Also keeps a few counters for diagnosing "am I actually receiving
 * anything?" from the console:
 *     import { getSocketDiagnostics } from '@/services/adminSocketBus';
 *     console.log(getSocketDiagnostics());
 *
 * A throwing listener never breaks the socket or other listeners.
 */

export interface SocketEvent {
  type: string;
  rawType: string;
  data: any;
  raw: any;
  receivedAt: number;
}

type Listener = (event: SocketEvent) => void;

const listeners = new Set<Listener>();

const diagnostics = {
  status: 'disconnected' as string,
  connectedAt: null as number | null,
  lastFrameAt: null as number | null,
  reconnects: 0,
  framesByType: {} as Record<string, number>,
};

export function subscribeSocketEvents(listener: Listener): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

/** Subscribe to one or more normalised types. */
export function subscribeSocketType(types: string | string[], listener: Listener): () => void {
  const wanted = new Set(Array.isArray(types) ? types : [types]);
  return subscribeSocketEvents((e) => {
    if (wanted.has(e.type)) listener(e);
  });
}

export function publishSocketEvent(event: SocketEvent) {
  diagnostics.lastFrameAt = event.receivedAt;
  diagnostics.framesByType[event.type] = (diagnostics.framesByType[event.type] ?? 0) + 1;
  listeners.forEach((l) => {
    try {
      l(event);
    } catch (err) {
      console.warn('[adminSocketBus] a listener threw (ignored):', err);
    }
  });
}

/** Called by the hook on connection changes. */
export function noteSocketStatus(status: string) {
  if (status === 'connected') diagnostics.connectedAt = Date.now();
  if (status === 'reconnecting') diagnostics.reconnects += 1;
  diagnostics.status = status;
}

export function getSocketDiagnostics() {
  return { ...diagnostics, framesByType: { ...diagnostics.framesByType } };
}