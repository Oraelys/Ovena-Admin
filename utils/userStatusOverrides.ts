/**
 * utils/userStatusOverrides.ts
 *
 * Tiny in-session store of "this user's is_active was just changed by me".
 *
 * Why it exists: the Users tab list (useAdminUsers) and the rider screen
 * (AppDataContext) both hold cached copies of user data, and neither is
 * refetched when you come back from a detail screen. After a successful
 * PATCH /api/admin/users/{id}/status/, the acting screen records the new
 * value here; any screen showing that user merges it over its cached copy.
 *
 * Cleared on pull-to-refresh in the Users tab (a refresh replaces the
 * cache with server truth, so the overrides are no longer needed).
 * Keys are stringified ids so number/string ids from different endpoints
 * can't miss each other.
 */

import { useSyncExternalStore } from "react";

type Snapshot = ReadonlyMap<string, boolean>;

let snapshot: Snapshot = new Map();
const listeners = new Set<() => void>();

const emit = () => listeners.forEach((l) => l());
const subscribe = (listener: () => void) => {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
};

export function setUserActiveOverride(
  userId: number | string,
  isActive: boolean,
) {
  const next = new Map(snapshot);
  next.set(String(userId), isActive);
  snapshot = next;
  emit();
}

export function clearUserActiveOverrides() {
  if (snapshot.size === 0) return;
  snapshot = new Map();
  emit();
}

/** Subscribes the calling component; read with `.get(String(userId))`. */
export function useUserActiveOverrides(): Snapshot {
  return useSyncExternalStore(
    subscribe,
    () => snapshot,
    () => snapshot,
  );
}
