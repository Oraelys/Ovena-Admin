/**
 * hooks/useOrderLiveUpdates.ts
 *
 * Calls `onChange` (debounced) when the server pushes a frame about a
 * specific order, so a screen showing that order can refetch instead of
 * going stale. Uses the frames the socket hook publishes on
 * services/adminSocketBus — no change to the context needed.
 *
 *   useOrderLiveUpdates(hasValidId ? numericOrderId : null, refreshAfterAction);
 *
 * Which frames count:
 *   order_update        — when it's about THIS order, or when the payload
 *                         doesn't say which order (payload shape isn't
 *                         documented, so an unattributable update is treated
 *                         as possibly relevant). Pure driver-location ticks
 *                         are ignored — they can stream every few seconds.
 *   admin_notification  — only when its payload names THIS order
 *                         (order_cancelled, driver_assigned, status_override…).
 *
 * `onChange` may change identity every render; the latest one is always used.
 * Pass null for orderId to switch the hook off.
 */

import { useEffect, useRef } from 'react';
import { subscribeSocketType } from '@/services/adminSocketBus';
import { extractOrderId, isLocationOnlyUpdate } from '@/utils/adminSocket';

const DEFAULT_DEBOUNCE_MS = 1_500;

export function useOrderLiveUpdates(
  orderId: number | null,
  onChange: () => void,
  options: { debounceMs?: number } = {},
) {
  const onChangeRef = useRef(onChange);
  onChangeRef.current = onChange;
  const debounceMs = options.debounceMs ?? DEFAULT_DEBOUNCE_MS;

  useEffect(() => {
    if (orderId === null) return;
    let timer: ReturnType<typeof setTimeout> | null = null;

    const schedule = () => {
      if (timer) clearTimeout(timer);
      timer = setTimeout(() => {
        timer = null;
        onChangeRef.current();
      }, debounceMs);
    };

    const unsubscribe = subscribeSocketType(['order_update', 'admin_notification'], (event) => {
      const id = extractOrderId(event.data);
      if (id !== null && id !== orderId) return; // about a different order

      if (event.type === 'order_update') {
        if (isLocationOnlyUpdate(event.data)) return;
        schedule(); // matches, or can't be attributed
      } else if (id === orderId) {
        schedule(); // a notification only counts if it names this order
      }
    });

    return () => {
      unsubscribe();
      if (timer) clearTimeout(timer);
    };
  }, [orderId, debounceMs]);
}