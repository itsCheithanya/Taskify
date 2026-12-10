import { randomUUID } from "node:crypto";
import type { Person } from "../models/entities.ts";
import type { RuntimeStore } from "../models/runtime-database.ts";
import {
  publicPersonColumns,
  scopeKey,
  scopePeople,
  scopedTasks,
  today,
  visibleProjects,
} from "../models/scope.ts";

export interface Preferences {
  daily_time: string;
  push: number;
  urgent: number;
  quiet_start: string;
  quiet_end: string;
  muted_projects: string;
  project_filter: string;
  task_filter: string;
}
export async function preferences(db: RuntimeStore, userId: string) {
  return (await db
    .prepare(
      "SELECT daily_time,push,urgent,quiet_start,quiet_end,muted_projects,project_filter,task_filter FROM preferences WHERE user_id=?",
    )
    .get(userId)) as unknown as Preferences;
}
export function orgTime(timezone: string, now = new Date()) {
  return new Intl.DateTimeFormat("en-GB", {
    timeZone: timezone,
    hour: "2-digit",
    minute: "2-digit",
    hour12: false,
  }).format(now);
}
function nextDay(date: string) {
  const next = new Date(`${date}T00:00:00Z`);
  next.setUTCDate(next.getUTCDate() + 1);
  return next.toISOString().slice(0, 10);
}
export async function refreshInbox(db: RuntimeStore, timezone: string, now = new Date()) {
  const date = today(timezone, now);
  const tomorrow = nextDay(date);
  const time = orgTime(timezone, now);
  const people = (await db
    .prepare(`SELECT ${publicPersonColumns} FROM users`)
    .all()) as unknown as Person[];
  (await db.exec("BEGIN"));
  try {
    for (const user of people) {
      const branch = (await scopePeople(db, user.id));
      const key = scopeKey(branch);
      // Old snapshots must not survive a reporting change or reassignment.
      (await db.prepare("DELETE FROM notifications WHERE user_id=? AND scope_key<>?").run(user.id, key));
      const tasks = (await scopedTasks(db, user.id));
      const projects = (await visibleProjects(db, user, tasks, branch, date));
      const prefs = (await preferences(db, user.id));
      for (const p of projects) {
        const projectTasks = tasks.filter((t) => t.project_id === p.id);
        const taskVersions = projectTasks
          .map((t) => `${t.id}:${t.owner_id}`)
          .sort()
          .join("|");
        const riskKeys = projectTasks
          .flatMap((t) => [
            ...(t.phase === "Blocked" ? [`blocked:${t.id}:${t.blocker}`] : []),
            ...(t.phase !== "Done" && t.due_date < date ? [`overdue:${t.id}`] : []),
          ])
          .sort();
        // Deadline escalation: alert this user about overdue work owned by people they oversee
        // (never their own tasks), so parents up the reporting tree hear about missed deadlines
        // even when the assignee hasn't flagged it.
        const escalations = projectTasks
          .filter((t) => t.owner_id !== user.id && t.phase !== "Done" && t.due_date < date)
          .map((t) => ({
            taskId: t.id,
            title: t.title,
            ownerId: t.owner_id,
            ownerName: branch.find((person) => person.id === t.owner_id)?.name ?? t.owner_id,
            dueDate: t.due_date,
          }))
          .sort((a, b) => a.dueDate.localeCompare(b.dueDate) || a.taskId.localeCompare(b.taskId));
        const reminders = projectTasks
          .filter((t) => t.owner_id === user.id && t.phase !== "Done" && t.due_date < date)
          .map((t) => ({
            taskId: t.id,
            title: t.title,
            ownerId: t.owner_id,
            ownerName: user.name,
            dueDate: t.due_date,
          }))
          .sort((a, b) => a.dueDate.localeCompare(b.dueDate) || a.taskId.localeCompare(b.taskId));
        const dueSoon = projectTasks
          .filter((t) => t.owner_id === user.id && t.phase !== "Done" && t.due_date >= date && t.due_date <= tomorrow)
          .map((t) => ({
            taskId: t.id,
            title: t.title,
            ownerId: t.owner_id,
            ownerName: user.name,
            dueDate: t.due_date,
          }))
          .sort((a, b) => a.dueDate.localeCompare(b.dueDate) || a.taskId.localeCompare(b.taskId));
        const snapshot = JSON.stringify({
          summary: p.summary,
          taskVersions,
          riskKeys,
          escalations,
          reminders,
          dueSoon,
          snapshotAt: `${date}T${time}:00`,
        });
        const existingRows = (await db
          .prepare("SELECT id,snapshot FROM notifications WHERE user_id=? AND project_id=?")
          .all(user.id, p.id));
        for (const row of existingRows) {
          const previous = JSON.parse(String(row.snapshot)) as { taskVersions: string };
          if (previous.taskVersions !== taskVersions)
            (await db.prepare("DELETE FROM notifications WHERE id=?").run(String(row.id)));
        }
        const kinds = time >= prefs.daily_time ? ["brief"] : [];
        if (prefs.urgent && (p.summary.overdue || p.summary.blocked)) kinds.push("attention");
        if (escalations.length) kinds.push("escalation");
        if (reminders.length) kinds.push("reminder");
        if (dueSoon.length) kinds.push("due_soon");
        for (const kind of kinds) {
          // A single group per project/day/type, never one alert per routine transition.
          const stamp = `${date}T00:00:00`;
          const existing = (await db
            .prepare(
              "SELECT id,snapshot FROM notifications WHERE user_id=? AND project_id=? AND kind=? AND substr(created_at,1,10)=?",
            )
            .get(user.id, p.id, kind, date));
          if (!existing)
            (await db.prepare(
              "INSERT INTO notifications(id,user_id,project_id,kind,snapshot,scope_key,created_at) VALUES (?,?,?,?,?,?,?)",
            ).run(randomUUID(), user.id, p.id, kind, snapshot, key, stamp));
          else if (kind === "attention") {
            const previous = JSON.parse(String(existing.snapshot)) as { riskKeys?: string[] };
            const oldRisks = previous.riskKeys ?? [];
            if (riskKeys.some((risk) => !oldRisks.includes(risk))) {
              (await db.prepare(
                "UPDATE notifications SET snapshot=?,read_at=NULL,push_sent=0 WHERE id=?",
              ).run(snapshot, String(existing.id)));
            } else if (riskKeys.length !== oldRisks.length) {
              (await db.prepare("UPDATE notifications SET snapshot=? WHERE id=?").run(
                snapshot,
                String(existing.id),
              ));
            }
          } else if (kind === "escalation" || kind === "reminder" || kind === "due_soon") {
            const previous = JSON.parse(String(existing.snapshot)) as {
              escalations?: { taskId: string }[];
              reminders?: { taskId: string }[];
              dueSoon?: { taskId: string }[];
            };
            const currentItems = kind === "escalation" ? escalations : kind === "reminder" ? reminders : dueSoon;
            const oldItems = (kind === "escalation"
              ? previous.escalations
              : kind === "reminder" ? previous.reminders : previous.dueSoon) ?? [];
            const oldIds = oldItems.map((e) => e.taskId);
            if (currentItems.some((item) => !oldIds.includes(item.taskId))) {
              (await db.prepare(
                "UPDATE notifications SET snapshot=?,read_at=NULL,push_sent=0 WHERE id=?",
              ).run(snapshot, String(existing.id)));
            } else if (JSON.stringify(oldItems) !== JSON.stringify(currentItems)) {
              (await db.prepare("UPDATE notifications SET snapshot=? WHERE id=?").run(
                snapshot,
                String(existing.id),
              ));
            }
          }
        }
        for (const [kind, items] of [["escalation", escalations], ["reminder", reminders], ["due_soon", dueSoon]] as const) {
          if (!items.length)
            (await db.prepare("DELETE FROM notifications WHERE user_id=? AND project_id=? AND kind=? AND substr(created_at,1,10)=?")
              .run(user.id, p.id, kind, date));
        }
      }
      const visibleIds = new Set(projects.map((p) => p.id));
      for (const row of (await db
        .prepare("SELECT id,project_id FROM notifications WHERE user_id=?")
        .all(user.id))) {
        if (!visibleIds.has(String(row.project_id)))
          (await db.prepare("DELETE FROM notifications WHERE id=?").run(String(row.id)));
      }
    }
    (await db.exec("COMMIT"));
  } catch (error) {
    (await db.exec("ROLLBACK"));
    throw error;
  }
}
export async function deliverPush(db: RuntimeStore, timezone: string) {
  if (process.env.PUSH_ENABLED !== "true") return;
  const rows = (await db
    .prepare(`SELECT n.id,n.user_id,n.project_id,n.kind,p.* FROM notifications n
    JOIN preferences p ON p.user_id=n.user_id WHERE n.push_sent=0 AND p.push=1 AND substr(n.created_at,1,10)=?`)
    .all(today(timezone)));
  for (const row of rows) {
    const time = orgTime(timezone);
    const start = String(row.quiet_start),
      end = String(row.quiet_end);
    const quiet =
      start < end ? time >= start && time < end : start > end && (time >= start || time < end);
    const muted: string[] = JSON.parse(String(row.muted_projects));
    if (
      quiet ||
      muted.includes(String(row.project_id)) ||
      ((row.kind === "attention" || row.kind === "escalation" || row.kind === "reminder") && !row.urgent)
    )
      continue;
    const devices = (await db
      .prepare("SELECT token FROM devices WHERE user_id=?")
      .all(String(row.user_id)));
    if (!devices.length) continue;
    const response = await fetch("https://exp.host/--/api/v2/push/send", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(
        devices.map((d) => ({
          to: d.token,
          title: "Orbit",
          body: row.kind === "due_soon"
            ? "You have tasks due today or tomorrow. Open Orbit to review them."
            : row.kind === "reminder"
            ? "You have overdue tasks. Open Orbit to review them."
            : row.kind === "escalation"
              ? "A task in your reporting scope is overdue. Open Orbit to review it."
              : row.kind === "attention"
                ? "Your project needs attention. Open Orbit to review it."
                : "Your project brief is ready.",
          sound: "default",
        })),
      ),
      signal: AbortSignal.timeout(15_000),
    });
    if (!response.ok) throw new Error(`Push delivery failed (${response.status})`);
    const result = (await response.json()) as { data?: { status: string }[] };
    if (!result.data?.length || result.data.some((ticket) => ticket.status !== "ok"))
      throw new Error("Expo rejected a push ticket; verify the registered devices.");
    (await db.prepare("UPDATE notifications SET push_sent=1 WHERE id=?").run(String(row.id)));
  }
}
