import { useState } from "react";
import { Platform } from "react-native";
import Constants from "expo-constants";
import type { Api } from "../api/client";
import type { Workspace } from "../models/types";
import { prefsInput } from "../models/preferences";
import { message } from "./message";

export function usePreferencesEditor(workspace: Workspace, api: Api, onSaved: () => Promise<void>) {
  const [prefs, setPrefs] = useState(() => prefsInput(workspace.preferences));
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [success, setSuccess] = useState("");
  const [deviceToken, setDeviceToken] = useState<string | null>(null);
  async function enablePush(value: boolean) {
    setError("");
    if (!value) {
      setPrefs((p) => ({ ...p, push: false }));
      return;
    }
    if (Platform.OS === "web") {
      setError(
        "Push is available in the iOS or Android development/production build. The in-app inbox works here.",
      );
      return;
    }
    if (!workspace.pushAvailable) {
      setError("Push delivery is not configured on this server. Your inbox remains available.");
      return;
    }
    try {
      const Notifications = await import("expo-notifications");
      if (Platform.OS === "android")
        await Notifications.setNotificationChannelAsync("default", {
          name: "Project briefs",
          importance: Notifications.AndroidImportance.DEFAULT,
        });
      const permission = await Notifications.requestPermissionsAsync();
      if (permission.status !== "granted") {
        setError("Notification permission was not granted. You can continue using your inbox.");
        return;
      }
      const projectId =
        Constants.expoConfig?.extra?.eas?.projectId ?? Constants.easConfig?.projectId;
      if (!projectId) {
        setError("An EAS project ID is needed for push. Configure your native build first.");
        return;
      }
      const token = (await Notifications.getExpoPushTokenAsync({ projectId })).data;
      setDeviceToken(token);
      setPrefs((p) => ({ ...p, push: true }));
    } catch (e) {
      setError(message(e));
    }
  }
  async function save() {
    setBusy(true);
    setError("");
    setSuccess("");
    try {
      if (deviceToken && prefs.push) await api("/devices", "POST", { token: deviceToken });
      await api("/preferences", "PUT", prefs);
      await onSaved();
      setSuccess("Preferences saved.");
    } catch (e) {
      setError(message(e));
    } finally {
      setBusy(false);
    }
  }
  return {
    prefs, setPrefs, error, busy, success, enablePush, save,
  };
}
