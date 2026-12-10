import { useEffect, useRef, useState } from "react";
import type { Api } from "../api/client";
import {
  cancelReminders,
  notificationsSupported,
  onReminderOpened,
  pushToken,
  requestNotificationPermission,
  scheduleReminders,
  setupNotifications,
} from "../api/deviceNotifications";
import { planReminders } from "../models/reminders";
import type { Workspace } from "../models/types";

/**
 * Asks for notification permission on first launch, keeps on-device deadline reminders in sync
 * with the signed-in user's tasks and registers the device for server push when available.
 */
export function useTaskReminders(
  workspace: Workspace | null,
  token: string | null,
  api: Api,
  onOpenTask: (taskId: string) => void,
) {
  const [granted, setGranted] = useState(false);
  const scheduled = useRef("");
  const registered = useRef<string | null>(null);
  const openTask = useRef(onOpenTask);
  openTask.current = onOpenTask;

  useEffect(() => {
    if (!notificationsSupported) return;
    let cleanup = () => {};
    let active = true;
    (async () => {
      await setupNotifications();
      const allowed = await requestNotificationPermission();
      if (!active) return;
      setGranted(allowed);
      const remove = await onReminderOpened((taskId) => openTask.current(taskId));
      if (active) cleanup = remove;
      else remove();
    })().catch(() => {});
    return () => {
      active = false;
      cleanup();
    };
  }, []);

  useEffect(() => {
    if (!granted) return;
    if (!token || !workspace || workspace.impersonating) {
      if (scheduled.current) {
        scheduled.current = "";
        void cancelReminders().catch(() => {});
      }
      return;
    }
    const plan = planReminders(workspace.tasks, workspace.user.id, new Date(), workspace.preferences.daily_time);
    const signature = plan.map((r) => `${r.id}@${r.at.getTime()}:${r.body}`).join("|");
    if (signature === scheduled.current) return;
    scheduled.current = signature;
    void scheduleReminders(plan).catch(() => {
      scheduled.current = "";
    });
  }, [granted, token, workspace]);

  useEffect(() => {
    if (!granted || !token || !workspace?.pushAvailable || workspace.impersonating) return;
    if (registered.current === token) return;
    registered.current = token;
    void (async () => {
      const device = await pushToken();
      if (device) await api("/devices", "POST", { token: device });
    })().catch(() => {
      registered.current = null;
    });
  }, [granted, token, workspace?.pushAvailable, workspace?.impersonating, api]);

  return { notificationsGranted: granted };
}
