import { getMessaging, getToken } from "@react-native-firebase/messaging";
import { useEffect } from "react";
import { PermissionsAndroid } from "react-native";

const requestUserPermission = async () => {
  const granted = await PermissionsAndroid.request(
    PermissionsAndroid.PERMISSIONS.POST_NOTIFICATIONS,
  );

  if (granted === PermissionsAndroid.RESULTS.GRANTED) {
    console.log("Notification permission granted.");
  } else {
    console.log("Notification permission denied.");
  }
};

const getFCMToken = async () => {
  try {
    const token = await getToken(getMessaging());
    console.log("FCM Token:", token);
    return token;
  } catch (error) {
    console.error("Error fetching FCM token:", error);
    throw error;
  }
};

export const useNotifications = () => {
  useEffect(() => {
    requestUserPermission();
    getFCMToken();
  }, []);
};
