import { Platform } from "react-native";
import Constants from "expo-constants";
import type { Reminder } from "../models/reminders";

const channelId = "deadlines";
export const notificationsSupported = Platform.OS !== "web";

async function native() {
  return import("expo-notifications");
}

/** Shows alerts while the app is open and creates the Android channel (required before the Android 13+ prompt). */
export async function setupNotifications() {
  if (!notificationsSupported) return;
  const Notifications = await native();
  Notifications.setNotificationHandler({
    handleNotification: async () => ({
      shouldShowBanner: true,
      shouldShowList: true,
      shouldPlaySound: true,
      shouldSetBadge: false,
    }),
  });
  if (Platform.OS === "android")
    await Notifications.setNotificationChannelAsync(channelId, {
      name: "Task deadlines",
      description: "Reminders before a task is due and when it becomes overdue.",
      importance: Notifications.AndroidImportance.HIGH,
    });
}

export async function requestNotificationPermission() {
  if (!notificationsSupported) return false;
  const Notifications = await native();
  const current = await Notifications.getPermissionsAsync();
  if (current.granted) return true;
  if (!current.canAskAgain) return false;
  return (await Notifications.requestPermissionsAsync()).granted;
}

export async function scheduleReminders(reminders: Reminder[]) {
  if (!notificationsSupported) return;
  const Notifications = await native();
  await Notifications.cancelAllScheduledNotificationsAsync();
  for (const reminder of reminders)
    await Notifications.scheduleNotificationAsync({
      identifier: reminder.id,
      content: { title: reminder.title, body: reminder.body, data: { taskId: reminder.taskId }, sound: "default" },
      trigger: { type: Notifications.SchedulableTriggerInputTypes.DATE, date: reminder.at, channelId },
    });
}

export async function cancelReminders() {
  if (!notificationsSupported) return;
  await (await native()).cancelAllScheduledNotificationsAsync();
}

/** Returns an Expo push token when the build has an EAS project (and FCM on Android); otherwise null. */
export async function pushToken() {
  if (!notificationsSupported) return null;
  const projectId = Constants.expoConfig?.extra?.eas?.projectId ?? Constants.easConfig?.projectId;
  if (!projectId) return null;
  try {
    return (await (await native()).getExpoPushTokenAsync({ projectId })).data;
  } catch {
    return null;
  }
}

/** Calls `onTask` when the user taps a reminder, including the one that cold-started the app. */
export async function onReminderOpened(onTask: (taskId: string) => void) {
  if (!notificationsSupported) return () => {};
  const Notifications = await native();
  const open = (response: { notification: { request: { content: { data?: Record<string, unknown> } } } } | null) => {
    const taskId = response?.notification.request.content.data?.taskId;
    if (typeof taskId === "string" && taskId) onTask(taskId);
  };
  open(await Notifications.getLastNotificationResponseAsync());
  const subscription = Notifications.addNotificationResponseReceivedListener(open);
  return () => subscription.remove();
}
