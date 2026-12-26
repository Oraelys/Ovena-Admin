/**
 * hooks/useDebouncedValue.ts
 *
 * Returns `value`, but only after it has stopped changing for `delayMs`.
 * Used so a search box fires one request when the admin pauses typing
 * instead of one per keystroke.
 */

import { useEffect, useState } from 'react';

export function useDebouncedValue<T>(value: T, delayMs: number): T {
  const [debounced, setDebounced] = useState(value);

  useEffect(() => {
    const id = setTimeout(() => setDebounced(value), delayMs);
    return () => clearTimeout(id);
  }, [value, delayMs]);

  return debounced;
}
