/**
 * utils/userStatusNotes.ts
 *
 * Remembers the REASON typed when an admin changes a user's status, so the
 * detail / rider screens can show it.
 *
 * Why client-side: the Swagger report only documents the reason on the
 * PATCH request/response — nothing says GET /api/admin/users/{id}/ returns
 * it later. Until the backend exposes it, the reason is saved here
 * (AsyncStorage, so it survives app restarts).
 *
 * Limits — keep in mind:
 *  - DEVICE-LOCAL: it only knows about changes made from this device.
 *  - A note is stored with the is_active value it applies to, and
 *    <StatusReasonNote> only shows it while the user's CURRENT is_active
 *    still matches. If someone else flips the status elsewhere, the stale
 *    note hides itself instead of lying.
 *  - Stored unencrypted and NOT cleared on logout by itself — call
 *    clearUserStatusNotes() from your logout flow if admins share devices.
 *  - Capped at MAX_NOTES (newest kept).
 *
 * If the backend starts returning the reason on the user detail response,
 * show that instead and this file can go.
 */

import AsyncStorage from '@react-native-async-storage/async-storage';
import { useEffect, useSyncExternalStore } from 'react';

const STORAGE_KEY = 'admin.userStatusNotes.v1';
const MAX_NOTES = 200;
const LOG_TAG = '[userStatusNotes]';

export interface UserStatusNote {
  /** The is_active value this note explains. */
  isActive: boolean;
  reason: string;
  /** ISO timestamp of when it was saved. */
  at: string;
}

type Snapshot = Readonly<Record<string, UserStatusNote>>;

let snapshot: Snapshot = {};
let hydrated = false;
let hydrating: Promise<void> | null = null;
const listeners = new Set<() => void>();

const emit = () => listeners.forEach((l) => l());
const subscribe = (listener: () => void) => {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
};

function ensureHydrated(): Promise<void> {
  if (hydrated) return Promise.resolve();
  if (hydrating) return hydrating;
  hydrating = (async () => {
    try {
      const raw = await AsyncStorage.getItem(STORAGE_KEY);
      if (raw) {
        const stored = JSON.parse(raw) as Record<string, UserStatusNote>;
        // Anything saved this session wins over what was on disk.
        snapshot = { ...stored, ...snapshot };
        emit();
      }
    } catch (err) {
      console.warn(`${LOG_TAG} ⚠️ Could not read stored notes (ignored):`, err);
    } finally {
      hydrated = true;
      hydrating = null;
    }
  })();
  return hydrating;
}

async function persist() {
  try {
    const newest = Object.entries(snapshot)
      .sort(([, a], [, b]) => (a.at < b.at ? 1 : -1))
      .slice(0, MAX_NOTES);
    await AsyncStorage.setItem(STORAGE_KEY, JSON.stringify(Object.fromEntries(newest)));
  } catch (err) {
    console.warn(`${LOG_TAG} ⚠️ Could not persist notes (ignored):`, err);
  }
}

export async function saveUserStatusNote(
  userId: number | string,
  note: { isActive: boolean; reason: string },
) {
  await ensureHydrated(); // so persisting can't overwrite notes still on disk
  snapshot = {
    ...snapshot,
    [String(userId)]: { isActive: note.isActive, reason: note.reason.trim(), at: new Date().toISOString() },
  };
  emit();
  await persist();
}

export async function clearUserStatusNotes() {
  snapshot = {};
  hydrated = true;
  emit();
  try {
    await AsyncStorage.removeItem(STORAGE_KEY);
  } catch {
    /* ignore */
  }
}

/** The saved note for one user (or undefined). Triggers hydration on first use. */
export function useUserStatusNote(userId: number | string): UserStatusNote | undefined {
  useEffect(() => {
    ensureHydrated();
  }, []);
  const snap = useSyncExternalStore(subscribe, () => snapshot, () => snapshot);
  return snap[String(userId)];
}