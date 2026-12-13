/**
 * services/pushDevice.ts
 *
 * Logout-side counterpart to hooks/useNotifications.ts. Kept separate (and
 * free of any AuthContext import) so AuthContext can call it without a
 * circular dependency.
 */

import { getMessaging, getToken } from "@react-native-firebase/messaging";
import AsyncStorage from "@react-native-async-storage/async-storage";
import { Platform } from "react-native";

import { DevicePlatform, unregisterDevice } from "./actionsApi";

const LOG_TAG = "[pushDevice]";

/** Remembers which token+admin was last registered (read by useNotifications). */
export const REGISTERED_KEY = "ovena_fcm_registered_v1";

const UNREGISTER_TIMEOUT_MS = 4000;

/**
 * Best-effort: tells the backend to stop pushing to this device for the
 * signed-in admin. MUST run while the session's access token is still valid
 * (i.e. before the session is cleared).
 *
 * Never throws and never blocks logout for long — a slow or offline network
 * gives up after UNREGISTER_TIMEOUT_MS. The "already registered" marker is
 * cleared either way, so the next login always registers again.
 */
export async function unregisterPushDevice(accessToken: string): Promise<void> {
  try {
    const token = await getToken(getMessaging());
    if (!token) return;

    const platform: DevicePlatform = Platform.OS === "ios" ? "ios" : "android";

    await Promise.race([
      unregisterDevice({ token, platform }, accessToken),
      new Promise<never>((_, reject) =>
        setTimeout(() => reject(new Error("timed out")), UNREGISTER_TIMEOUT_MS),
      ),
    ]);
  } catch (err) {
    console.warn(
      `${LOG_TAG} ⚠️ Unregister failed — continuing with logout:`,
      (err as Error).message,
    );
  } finally {
    AsyncStorage.removeItem(REGISTERED_KEY).catch(() => {});
  }
}