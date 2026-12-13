/**
 * hooks/useNotifications.ts
 *
 * Asks for notification permission, fetches the FCM token and registers it
 * with POST /api/admin/notifications/register-device/.
 *
 * Rules:
 *  - Runs only while an admin is signed in (the endpoint needs a Bearer
 *    token), and again after every login — so the token is tied to whoever
 *    is signed in on this device.
 *  - Re-registers when Firebase rotates the token (onTokenRefresh).
 *  - Skips the request if this exact token was already registered for this
 *    admin (remembered in AsyncStorage). A FAILED registration isn't
 *    remembered, so it retries on the next launch / login.
 */

import AsyncStorage from "@react-native-async-storage/async-storage";
import {
  getMessaging,
  getToken,
  onTokenRefresh,
  requestPermission,
} from "@react-native-firebase/messaging";
import { useEffect } from "react";
import { PermissionsAndroid, Platform } from "react-native";

import { useAuth } from "@/context/AuthContext";
import { DevicePlatform, registerDevice } from "@/services/actionsApi";
import { REGISTERED_KEY } from "@/services/pushDevice";

const LOG_TAG = "[useNotifications]";

const requestUserPermission = async (): Promise<boolean> => {
  if (Platform.OS === "android") {
    // POST_NOTIFICATIONS only exists on Android 13+ (API 33)
    if (Platform.Version >= 33) {
      const result = await PermissionsAndroid.request(
        PermissionsAndroid.PERMISSIONS.POST_NOTIFICATIONS,
      );
      return result === PermissionsAndroid.RESULTS.GRANTED;
    }
    return true;
  }
  // iOS
  const status = await requestPermission(getMessaging());
  return status === 1 || status === 2; // AUTHORIZED or PROVISIONAL
};

const getFCMToken = async (): Promise<string | null> => {
  try {
    const token = await getToken(getMessaging());
    console.log(`${LOG_TAG} FCM Token:`, token);
    return token;
  } catch (error) {
    console.error(`${LOG_TAG} Error fetching FCM token:`, error);
    return null;
  }
};

const platform: DevicePlatform = Platform.OS === "ios" ? "ios" : "android";

async function syncToken(token: string, userId: string, accessToken: string) {
  try {
    const stored = await AsyncStorage.getItem(REGISTERED_KEY);
    if (stored) {
      const prev = JSON.parse(stored) as { token: string; userId: string };
      if (prev.token === token && prev.userId === userId) {
        console.log(
          `${LOG_TAG} ⏭️ Token already registered for this admin — skipping`,
        );
        return;
      }
    }
  } catch {
    // unreadable cache → just register again
  }

  try {
    await registerDevice({ token, platform }, accessToken);
    await AsyncStorage.setItem(
      REGISTERED_KEY,
      JSON.stringify({ token, userId }),
    );
  } catch (err) {
    // Not remembered → retried next launch / login. Never crash the app over this.
    console.warn(
      `${LOG_TAG} ⚠️ Device registration failed:`,
      (err as Error).message,
    );
  }
}

export const useNotifications = () => {
  const { isAuthenticated, tokens, user } = useAuth();
  const accessToken = tokens?.accessToken;
  const userId = user?.id ?? "";

  useEffect(() => {
    if (!isAuthenticated || !accessToken) return;

    let cancelled = false;

    (async () => {
      const allowed = await requestUserPermission();
      if (!allowed || cancelled) return;
      const token = await getFCMToken();
      if (!token || cancelled) return;
      await syncToken(token, userId, accessToken);
    })();

    // Firebase can rotate the token while the app is running.
    const unsubscribe = onTokenRefresh(getMessaging(), (newToken) => {
      console.log(`${LOG_TAG} 🔄 FCM token refreshed`);
      syncToken(newToken, userId, accessToken);
    });

    return () => {
      cancelled = true;
      unsubscribe();
    };
    // `tokens` only changes on login/logout/rehydrate (not on each 5-min
    // refresh), so this doesn't re-run constantly.
  }, [isAuthenticated, accessToken, userId]);
};
