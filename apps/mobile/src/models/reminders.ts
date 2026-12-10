import type { Task } from "./types";

export interface Reminder {
  id: string;
  taskId: string | null;
  title: string;
  body: string;
  at: Date;
}

const dayMs = 24 * 60 * 60 * 1000;

function localAt(date: string, offsetDays: number, time: string) {
  const [y, m, d] = date.split("-").map(Number);
  const [hh, mm] = time.split(":").map(Number);
  return new Date(y!, m! - 1, d! + offsetDays, hh || 0, mm || 0, 0, 0);
}

function nextOccurrence(now: Date, time: string) {
  const [hh, mm] = time.split(":").map(Number);
  const at = new Date(now.getFullYear(), now.getMonth(), now.getDate(), hh || 0, mm || 0, 0, 0);
  return at > now ? at : new Date(at.getTime() + dayMs);
}

/**
 * Plans on-device deadline reminders for the signed-in user's open tasks:
 * the day before, the due day and the day after (overdue), all at `time`.
 * Tasks whose overdue alert has already passed are grouped into one daily summary.
 */
export function planReminders(tasks: Task[], userId: string, now: Date, time = "09:00", limit = 60): Reminder[] {
  const reminders: Reminder[] = [];
  const lapsed: Task[] = [];
  for (const task of tasks) {
    if (task.owner_id !== userId || task.phase === "Done" || !/^\d{4}-\d{2}-\d{2}$/.test(task.due_date)) continue;
    const overdueAt = localAt(task.due_date, 1, time);
    if (overdueAt <= now) {
      lapsed.push(task);
      continue;
    }
    const candidates: Reminder[] = [
      { id: `${task.id}:before`, taskId: task.id, title: "Due tomorrow", body: `${task.title} (${task.project_name}) is due tomorrow.`, at: localAt(task.due_date, -1, time) },
      { id: `${task.id}:due`, taskId: task.id, title: "Due today", body: `${task.title} (${task.project_name}) is due today.`, at: localAt(task.due_date, 0, time) },
      { id: `${task.id}:overdue`, taskId: task.id, title: "Task overdue", body: `${task.title} (${task.project_name}) is past its deadline.`, at: overdueAt },
    ];
    reminders.push(...candidates.filter((reminder) => reminder.at > now));
  }
  if (lapsed.length) {
    const single = lapsed.length === 1 ? lapsed[0]! : null;
    reminders.push({
      id: "overdue-summary",
      taskId: single?.id ?? null,
      title: "Overdue tasks",
      body: single
        ? `${single.title} (${single.project_name}) is overdue.`
        : `You have ${lapsed.length} overdue tasks. Open Orbit to review them.`,
      at: nextOccurrence(now, time),
    });
  }
  return reminders.sort((a, b) => a.at.getTime() - b.at.getTime() || a.id.localeCompare(b.id)).slice(0, limit);
}
