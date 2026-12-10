import assert from "node:assert/strict";
import { test } from "node:test";
import { planReminders } from "../models/reminders.ts";
import type { Task } from "../models/types.ts";

const task = (id: string, due_date: string, extra: Partial<Task> = {}): Task => ({
  id, title: id, project_id: "p", owner_id: "me", phase: "In progress", due_date, description: "", blocker: "",
  completed_at: null, completed_by: null, updated_at: "", version: 1, owner_name: "Me", project_name: "Orbit",
  overdue: false, ...extra,
});

test("own open tasks get reminders the day before, on the due day and when overdue", () => {
  const now = new Date(2026, 5, 10, 8, 0);
  const plan = planReminders([
    task("soon", "2026-06-12"),
    task("done", "2026-06-12", { phase: "Done" }),
    task("theirs", "2026-06-12", { owner_id: "someone" }),
  ], "me", now, "09:30");
  assert.deepEqual(plan.map((r) => [r.id, r.at.getDate(), r.at.getHours(), r.at.getMinutes()]), [
    ["soon:before", 11, 9, 30],
    ["soon:due", 12, 9, 30],
    ["soon:overdue", 13, 9, 30],
  ]);
});

test("reminders already in the past are skipped and lapsed tasks share one overdue summary", () => {
  const now = new Date(2026, 5, 10, 10, 0);
  const plan = planReminders([task("today", "2026-06-10"), task("late1", "2026-06-01"), task("late2", "2026-06-05")], "me", now);
  assert.deepEqual(plan.map((r) => r.id).sort(), ["overdue-summary", "today:overdue"]);
  const summary = plan.find((r) => r.id === "overdue-summary")!;
  assert.equal(summary.taskId, null);
  assert.match(summary.body, /2 overdue tasks/);
  assert.equal(summary.at.getDate(), 11);
});

test("the plan is capped to the platform's scheduling limit", () => {
  const now = new Date(2026, 0, 1, 8, 0);
  const tasks = Array.from({ length: 40 }, (_, i) => task(`t${i}`, "2026-03-01"));
  assert.equal(planReminders(tasks, "me", now).length, 60);
});
