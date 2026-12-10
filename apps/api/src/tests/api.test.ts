import { after, before, test } from "node:test";
import assert from "node:assert/strict";
import type { Server } from "node:http";
import type { INestApplication } from "@nestjs/common";
import { createApp } from "../routes/app.ts";
import { seedDatabase } from "../models/demo-data.ts";
import { deliverPush, refreshInbox } from "../services/notifications.ts";
import { createTestDatabase } from "./postgres-test-helpers.ts";
import { today } from "../models/scope.ts";

const fixture = await createTestDatabase();
const db = fixture.db;
const password = "test-only-password-123";
let server: Server;
let app: INestApplication;
let base: string;
const tokens: Record<string, string> = {};
interface Summary {
  total: number;
  done: number;
  inProgress: number;
  notStarted: number;
  blocked: number;
  overdue: number;
}
interface Workspace {
  summary: Summary;
  projectSummary: { total: number; done: number; inProgress: number; notStarted: number };
  projects: { id: string; summary: Summary }[];
  tasks: { id: string; owner_id: string; phase: string; version: number }[];
  people: { id: string }[];
}
async function call<T>(path: string, user?: string, method = "GET", body?: unknown) {
  const response = await fetch(`${base}/api${path}`, {
    method,
    headers: {
      "Content-Type": "application/json",
      ...(user ? { Authorization: `Bearer ${tokens[user]}` } : {}),
    },
    ...(body === undefined ? {} : { body: JSON.stringify(body) }),
  });
  return { status: response.status, data: (await response.json()) as T };
}
before(async () => {
  await db.runInContext(() => seedDatabase(db, password));
  app = await createApp(db, { now: () => new Date("2026-12-01T04:30:00Z") });
  await app.listen(0, "127.0.0.1");
  server = app.getHttpServer();
  const address = server.address();
  assert(address && typeof address !== "string");
  base = `http://127.0.0.1:${address.port}`;
  for (const id of ["ceo", "maya", "alex", "leo", "nina", "priya", "jordan"]) {
    const login = await call<{ token: string }>("/login", undefined, "POST", {
      email: `${id}@orbit.demo`,
      password,
    });
    assert.equal(login.status, 200);
    tokens[id] = login.data.token;
  }
});
after(async () => {
  await app.close();
  await fixture.close();
});
test("requires authentication and rejects bad credentials", async () => {
  return db.runInContext(async () => {
  assert.equal((await call("/workspace")).status, 401);
  assert.equal(
    (await call("/login", undefined, "POST", { email: "ceo@orbit.demo", password: "wrong" }))
      .status,
    401,
  );

  });
});
test("multiple reporting invitations require consent, prevent cycles, and revoke scope", async () => {
  return db.runInContext(async () => {
  const workspace = async (id: string) => (await call<Omit<Workspace, "people"> & {
    reporting: { managers: { id: string }[]; incomingRequests: { id: string }[]; outgoingRequests: { id: string }[] };
    people: { id: string; parent_ids: string[] }[];
  }>("/workspace", id)).data;
  const invite = (user: string, email: string) => call("/reporting/requests", user, "POST", { email });
  const respond = (user: string, id: string, accept: boolean) => call(`/reporting/requests/${id}`, user, "POST", { accept });
  try {
    assert.equal((await invite("leo", "priya@orbit.demo")).status, 201);
    assert.equal((await invite("leo", "jordan@orbit.demo")).status, 201);
    assert(!(await workspace("priya")).people.some((p) => p.id === "leo"));
    assert(!(await workspace("jordan")).people.some((p) => p.id === "leo"));
    assert((await workspace("leo")).reporting.outgoingRequests.some((p) => p.id === "priya"));
    assert((await workspace("priya")).reporting.incomingRequests.some((p) => p.id === "leo"));
    assert.equal((await respond("priya", "leo", true)).status, 200);
    assert.equal((await respond("jordan", "leo", true)).status, 200);
    assert((await workspace("priya")).people.some((p) => p.id === "leo"));
    assert((await workspace("jordan")).people.some((p) => p.id === "leo"));
    assert.deepEqual((await workspace("leo")).reporting.managers.map((p) => p.id).sort(), ["alex", "jordan", "priya"]);
    const root = await workspace("ceo");
    assert.deepEqual(root.people.find((p) => p.id === "leo")?.parent_ids.slice().sort(), ["alex", "jordan", "priya"]);
    assert.equal(new Set(root.tasks.map((t) => t.id)).size, root.tasks.length);
    (await db.prepare("INSERT INTO delegates(owner_id,delegate_id,created_at) VALUES (?,?,?)").run("priya", "alex", "2026-01-01"));
    const switched = await call<{ token: string }>("/impersonate", "alex", "POST", { personId: "priya" });
    assert.equal(switched.status, 200);
    tokens.reportingImpersonation = switched.data.token;
    assert((await workspace("reportingImpersonation")).people.some((p) => p.id === "leo"));
    assert.equal((await invite("reportingImpersonation", "jordan@orbit.demo")).status, 403);
    assert.equal((await call("/reporting/links/leo", "reportingImpersonation", "DELETE")).status, 403);
    assert.equal((await invite("ceo", "leo@orbit.demo")).status, 400);
    assert.equal((await call("/reporting/links/leo", "priya", "DELETE")).status, 200);
    assert(!(await workspace("priya")).people.some((p) => p.id === "leo"));
    assert((await workspace("jordan")).people.some((p) => p.id === "leo"));
    assert.equal((await invite("leo", "priya@orbit.demo")).status, 201);
    assert.equal((await respond("priya", "leo", false)).status, 200);
    assert(!(await workspace("priya")).people.some((p) => p.id === "leo"));
    assert.equal((await invite("leo", "priya@orbit.demo")).status, 201);
    assert.equal((await call("/reporting/requests/priya", "leo", "DELETE")).status, 200);
    assert.equal((await respond("priya", "leo", true)).status, 404);
    assert.equal((await invite("priya", "leo@orbit.demo")).status, 201);
    assert.equal((await invite("leo", "priya@orbit.demo")).status, 201);
    assert.equal((await respond("priya", "leo", true)).status, 200);
    assert.equal((await respond("leo", "priya", true)).status, 400);
    assert.equal((await call("/reporting/requests/leo", "priya", "DELETE")).status, 200);
  } finally {
    (await db.prepare("DELETE FROM delegates WHERE owner_id='priya' AND delegate_id='alex'").run());
    (await db.prepare("DELETE FROM reporting_requests WHERE user_id IN ('leo','priya')").run());
    (await db.prepare("DELETE FROM reporting_links WHERE user_id IN ('leo','priya')").run());
  }

  });
});

test("seeded company snapshot matches the design exactly", async () => {
  return db.runInContext(async () => {
  const { data } = await call<Workspace>("/workspace", "ceo");
  assert.deepEqual(data.summary, {
    total: 128,
    done: 78,
    inProgress: 32,
    notStarted: 12,
    blocked: 6,
    overdue: 9,
  });
  assert.deepEqual(
    { ...data.projectSummary },
    { total: 12, done: 4, inProgress: 7, notStarted: 1, overdue: 2 },
  );
  assert.deepEqual(data.projects.find((p) => p.id === "orion")?.summary, {
    total: 40,
    done: 24,
    inProgress: 10,
    notStarted: 4,
    blocked: 2,
    overdue: 4,
  });

  });
});
test("manager sees descendants, not sibling projects, people or aggregate counts", async () => {
  return db.runInContext(async () => {
  const { data } = await call<Workspace>("/workspace", "alex");
  assert.deepEqual(data.projects.find((p) => p.id === "orion")?.summary, {
    total: 24,
    done: 15,
    inProgress: 6,
    notStarted: 2,
    blocked: 1,
    overdue: 3,
  });
  assert.deepEqual(data.people.map((p) => p.id).sort(), ["alex", "leo", "nina"]);
  assert(data.tasks.every((t) => ["alex", "leo", "nina"].includes(t.owner_id)));
  assert(!data.projects.some((p) => p.id === "data"));
  const ceo = (await call<Workspace>("/workspace", "ceo")).data;
  const siblingTask = ceo.tasks.find((t) => t.owner_id === "ava")!;
  assert.equal((await call(`/tasks/${siblingTask.id}`, "alex")).status, 404);
  assert.equal(
    (await call(`/tasks/${siblingTask.id}`, "alex", "PATCH", { phase: "Done", version: 1 })).status,
    404,
  );
  assert.equal(
    (await call(`/tasks/${siblingTask.id}/comments`, "alex", "POST", { message: "no" })).status,
    404,
  );

  });
});
test("employee is limited to own assignments, including project context and writes", async () => {
  return db.runInContext(async () => {
  const { data } = await call<Workspace>("/workspace", "leo");
  assert(data.tasks.every((t) => t.owner_id === "leo"));
  assert.equal(data.people.length, 1);
  assert.equal(data.projects.find((p) => p.id === "orion")?.summary.total, 3);
  assert.equal((await call("/tasks", "leo", "POST", {})).status, 400);
  assert.equal((await call("/projects", "leo", "POST", {})).status, 400);

  });
});
test("Folk persona usernames authenticate case-insensitively with the correct reporting scope", async () => {
  return db.runInContext(async () => {
  for (const [username, id, role] of [
    ["folk.head", "ceo", "ceo"],
    ["folk.guide", "alex", "manager"],
    ["folk.member", "leo", "employee"],
  ] as const) {
    const login = await call<{
      token: string;
      user: { id: string; role: string; username: string };
    }>("/login", undefined, "POST", { email: ` ${username.toUpperCase()} `, password });
    assert.equal(login.status, 200);
    assert.equal(login.data.user.id, id);
    assert.equal(login.data.user.role, role);
    assert.equal(login.data.user.username, username);
    tokens[username] = login.data.token;
    const own = (await call<Workspace>("/workspace", username)).data;
    const existing = (await call<Workspace>("/workspace", id)).data;
    assert.deepEqual(
      own.tasks.map((task) => task.id),
      existing.tasks.map((task) => task.id),
    );
    assert.deepEqual(own.people, existing.people);
    if (role === "employee") assert(own.tasks.every((task) => task.owner_id === id));
  }

  });
});
test("blocked reason validation, optimistic concurrency, completion actor and activity persist", async () => {
  return db.runInContext(async () => {
  assert.equal(
    (await call("/tasks/OR-024", "leo", "PATCH", { phase: "Blocked", blocker: "", version: 1 }))
      .status,
    400,
  );
  assert.equal(
    (await call("/tasks/OR-024", "leo", "PATCH", { phase: "Done", version: 1 })).status,
    200,
  );
  const detail = await call<{
    task: { completed_at: string; completed_by: string; version: number; blocker: string };
    activity: { message: string }[];
  }>("/tasks/OR-024", "leo");
  assert.equal(detail.data.task.completed_by, "leo");
  assert(detail.data.task.completed_at);
  assert.equal(detail.data.task.blocker, "");
  assert.equal(detail.data.task.version, 2);
  assert(detail.data.activity.some((a) => a.message === "Changed status to Done."));
  assert.equal(
    (await call("/tasks/OR-024", "alex", "PATCH", { phase: "In progress", version: 1 })).status,
    409,
  );
  assert.equal(
    (await call("/tasks/OR-024/comments", "leo", "POST", { message: "Schema reviewed." })).status,
    201,
  );

  });
});
test("creation enforces both caller scope and owning branch, and validates real dates", async () => {
  return db.runInContext(async () => {
  const input = {
    title: "Test assignment",
    project_id: "orion",
    owner_id: "nina",
    due_date: "2026-12-14",
  };
  assert.equal((await call("/tasks", "alex", "POST", { ...input, owner_id: "ava" })).status, 404);
  assert.equal((await call("/tasks", "ceo", "POST", { ...input, owner_id: "jordan" })).status, 404);
  assert.equal(
    (await call("/tasks", "alex", "POST", { ...input, due_date: "2026-02-31" })).status,
    400,
  );
  const created = await call<{ id: string }>("/tasks", "alex", "POST", input);
  assert.equal(created.status, 201);
  assert.equal((await call(`/tasks/${created.data.id}`, "leo")).status, 404);
  assert.equal((await call(`/tasks/${created.data.id}`, "alex")).status, 200);

  });
});
test("editing task fields enforces scope, preserves concurrency and updates activity", async () => {
  return db.runInContext(async () => {
  const projectA = await call<{ id: string }>("/projects", "alex", "POST", { name: "Edit source", owner_id: "alex", due_date: "2027-01-01" });
  const projectB = await call<{ id: string }>("/projects", "alex", "POST", { name: "Edit destination", owner_id: "nina", due_date: "2027-01-01" });
  const created = await call<{ id: string }>("/tasks", "alex", "POST", {
    title: "Original", project_id: projectA.data.id, owner_id: "leo", due_date: "2026-01-01",
  });
  assert.equal(created.status, 201);
  const id = created.data.id;
  const patch = (body: object) => call(`/tasks/${id}`, "alex", "PATCH", body);
  const ws = (await call<{ projects: { id: string; assignable_owner_ids: string[] }[] }>("/workspace", "alex")).data;
  assert.deepEqual(ws.projects.find((p) => p.id === projectB.data.id)?.assignable_owner_ids, ["nina"]);
  assert.equal((await patch({ version: 1, due_date: "2026-02-31" })).status, 400);
  assert.equal((await patch({ version: 1, title: "x" })).status, 400);
  assert.equal((await patch({ version: 1, phase: "Blocked", blocker: "x" })).status, 400);
  assert.equal((await patch({ version: 1, project_id: "data", owner_id: "leo" })).status, 404);
  assert.equal((await patch({ version: 1, project_id: projectB.data.id, owner_id: "leo" })).status, 404);
  assert.equal((await patch({ version: 1, owner_id: "ava" })).status, 404);
  assert.equal((await patch({
    version: 1, title: "Revised", project_id: projectB.data.id, owner_id: "nina",
    due_date: "2027-02-10", description: "Updated details", phase: "Blocked", blocker: "Waiting for review",
  })).status, 200);
  const detail = await call<{ task: { title: string; project_id: string; owner_id: string; due_date: string; description: string; phase: string; blocker: string; version: number }; activity: { message: string }[] }>(`/tasks/${id}`, "alex");
  assert.deepEqual(
    [detail.data.task.title, detail.data.task.project_id, detail.data.task.owner_id, detail.data.task.due_date, detail.data.task.description, detail.data.task.phase, detail.data.task.blocker, detail.data.task.version],
    ["Revised", projectB.data.id, "nina", "2027-02-10", "Updated details", "Blocked", "Waiting for review", 2],
  );
  assert(detail.data.activity.some((item) => item.message.includes("Updated task: title, project, assignee, due date, description, status.")));
  assert.equal((await call(`/tasks/${id}`, "leo")).status, 404);
  assert.equal((await call(`/tasks/${id}`, "nina")).status, 200);
  assert.equal((await patch({ version: 1, title: "Stale" })).status, 409);
  assert.equal((await patch({ version: 2, phase: "Done" })).status, 200);
  const completed = (await db.prepare("SELECT completed_at,completed_by FROM tasks WHERE id=?").get(id))!;
  assert(completed.completed_at);
  assert.equal((await patch({ version: 3, description: "Changed after completion" })).status, 200);
  assert.deepEqual((await db.prepare("SELECT completed_at,completed_by FROM tasks WHERE id=?").get(id)), completed);
  assert.equal((await patch({ version: 4, phase: "In progress" })).status, 200);
  assert.equal((await db.prepare("SELECT completed_at FROM tasks WHERE id=?").get(id))?.completed_at, null);

  });
});
test("editing an overdue task refreshes escalation details and removes resolved escalation", async () => {
  return db.runInContext(async () => {
  const project = await call<{ id: string }>("/projects", "alex", "POST", { name: "Escalation edit", owner_id: "alex", due_date: "2027-01-01" });
  const created = await call<{ id: string }>("/tasks", "alex", "POST", { title: "Original overdue", project_id: project.data.id, owner_id: "leo", due_date: "2026-01-01" });
  const notice = async () => (await call<{ notifications: { project_id: string; kind: string; escalations: { title: string; dueDate: string }[] }[] }>("/inbox", "alex")).data.notifications.find((item) => item.project_id === project.data.id && item.kind === "escalation");
  assert.equal((await notice())?.escalations[0]?.title, "Original overdue");
  assert.equal((await call(`/tasks/${created.data.id}`, "alex", "PATCH", { version: 1, title: "Revised overdue", due_date: "2026-02-01" })).status, 200);
  assert.deepEqual([(await notice())?.escalations[0]?.title, (await notice())?.escalations[0]?.dueDate], ["Revised overdue", "2026-02-01"]);
  assert.equal((await call(`/tasks/${created.data.id}`, "alex", "PATCH", { version: 2, due_date: "2027-01-01" })).status, 200);
  assert.equal(await notice(), undefined);

  });
});
test("project owner can change status while other viewers see scoped status", async () => {
  return db.runInContext(async () => {
  const input = { name: "Independent project", owner_id: "alex", due_date: "2026-12-20" };
  const created = await call<{ id: string }>("/projects", "alex", "POST", input);
  assert.equal(created.status, 201);
  assert.equal(
    (await call(`/projects/${created.data.id}`, "alex", "PATCH", { phase: "Done" })).status,
    200,
  );
  assert.equal(
    (await call(`/projects/${created.data.id}`, "ceo", "PATCH", { phase: "Done" })).status,
    404,
  );
  const company = (await call<{ projects: { id: string; phase: string }[] }>("/workspace", "ceo"))
    .data;
  const branch = (await call<{ projects: { id: string; phase: string }[] }>("/workspace", "alex"))
    .data;
  assert.equal(company.projects.find((p) => p.id === created.data.id)?.phase, "Not started");
  assert.equal(branch.projects.find((p) => p.id === created.data.id)?.phase, "Done");

  });
});
test("inbox groups are scoped, deduplicated and unread state belongs to recipient", async () => {
  return db.runInContext(async () => {
  await refreshInbox(db, "Asia/Kolkata", new Date("2026-12-01T04:30:00Z"));
  const { data } = await call<{
    notifications: { id: string; project_id: string; summary: Summary }[];
  }>("/inbox", "alex");
  assert(data.notifications.length);
  assert(!data.notifications.some((n) => n.project_id === "data"));
  const count = data.notifications.length;
  assert.equal(
    (await call<{ notifications: unknown[] }>("/inbox", "alex")).data.notifications.length,
    count,
  );
  (await db.prepare("UPDATE preferences SET daily_time='09:30' WHERE user_id='alex'").run());
  assert.equal(
    (await call<{ notifications: unknown[] }>("/inbox", "alex")).data.notifications.length,
    count,
    "Changing brief time must not send a second daily brief",
  );
  const id = data.notifications[0]!.id;
  assert.equal((await call(`/inbox/${id}`, "leo", "PATCH")).status, 404);
  assert.equal((await call(`/inbox/${id}`, "alex", "PATCH")).status, 200);

  });
});
test("reporting changes immediately remove tasks and stale notification snapshots", async () => {
  return db.runInContext(async () => {
  const old = (await call<Workspace>("/workspace", "alex")).data;
  const ninaTask = old.tasks.find((t) => t.owner_id === "nina")!;
  (await db.prepare("UPDATE users SET parent_id='priya' WHERE id='nina'").run());
  assert.equal((await call(`/tasks/${ninaTask.id}`, "alex")).status, 404);
  const current = (await call<Workspace>("/workspace", "alex")).data;
  assert(!current.tasks.some((t) => t.owner_id === "nina"));
  const inbox = (
    await call<{ notifications: { summary: Summary; project_id: string }[] }>("/inbox", "alex")
  ).data;
  const orion = current.projects.find((p) => p.id === "orion")!;
  assert(
    inbox.notifications
      .filter((n) => n.project_id === "orion")
      .every((n) => n.summary.total === orion.summary.total),
  );
  (await db.prepare("UPDATE users SET parent_id='alex' WHERE id='nina'").run());

  });
});
test("reassignment removes stale inbox snapshots, not only task details", async () => {
  return db.runInContext(async () => {
  await refreshInbox(db, "Asia/Kolkata");
  const task = (await db.prepare("SELECT id FROM tasks WHERE owner_id='leo' LIMIT 1").get())!;
  (await db.prepare("UPDATE tasks SET owner_id='nina' WHERE id=?").run(String(task.id)));
  const inbox = await call<{ notifications: { project_id: string; summary: Summary }[] }>(
    "/inbox",
    "leo",
  );
  const row = (await db.prepare("SELECT project_id FROM tasks WHERE id=?").get(String(task.id)))!;
  const workspace = (await call<Workspace>("/workspace", "leo")).data;
  assert(
    inbox.data.notifications
      .filter((n) => n.project_id === row.project_id)
      .every(
        (n) =>
          n.summary.total ===
          workspace.projects.find((p) => p.id === row.project_id)?.summary.total,
      ),
  );
  assert.equal((await call(`/tasks/${task.id}`, "leo")).status, 404);

  });
});
test("a new blocker reopens its existing project group without spamming new groups", async () => {
  return db.runInContext(async () => {
  const before = (
    await call<{ notifications: { id: string; project_id: string; kind: string }[] }>(
      "/inbox",
      "alex",
    )
  ).data.notifications;
  const group = before.find((n) => n.project_id === "orion" && n.kind === "attention")!;
  await call(`/inbox/${group.id}`, "alex", "PATCH");
  const task = (await db
    .prepare(
      "SELECT id,version FROM tasks WHERE owner_id='alex' AND project_id='orion' AND phase='Done' LIMIT 1",
    )
    .get())!;
  assert.equal(
    (
      await call(`/tasks/${task.id}`, "alex", "PATCH", {
        phase: "Blocked",
        blocker: "Waiting for review.",
        version: Number(task.version),
      })
    ).status,
    200,
  );
  const after = (
    await call<{
      notifications: { id: string; project_id: string; kind: string; read_at: string | null }[];
    }>("/inbox", "alex")
  ).data.notifications;
  assert.equal(after.filter((n) => n.project_id === "orion" && n.kind === "attention").length, 1);
  assert.equal(after.find((n) => n.id === group.id)?.read_at, null);

  });
});


test("preferences validate times and project access, and logout revokes the session", async () => {
  return db.runInContext(async () => {
  const prefs = {
    daily_time: "09:00",
    push: false,
    urgent: true,
    quiet_start: "20:00",
    quiet_end: "08:00",
    muted_projects: [],
    project_filter: "All",
    task_filter: "All",
  };
  assert.equal(
    (await call("/preferences", "alex", "PUT", { ...prefs, daily_time: "25:00" })).status,
    400,
  );
  assert.equal(
    (await call("/preferences", "alex", "PUT", { ...prefs, muted_projects: ["data"] })).status,
    404,
  );
  assert.equal(
    (await call("/preferences", "alex", "PUT", { ...prefs, daily_time: "10:30" })).status,
    200,
  );
  assert.equal((await call("/logout", "jordan", "POST")).status, 200);
  assert.equal((await call("/workspace", "jordan")).status, 401);

  });
});
test("Kanban creation validates the starting column and persists blockers, completion and activity", async () => {
  return db.runInContext(async () => {
  const input = {
    title: "Kanban assignment",
    project_id: "orion",
    owner_id: "nina",
    due_date: "2027-01-15",
  };
  assert.equal((await call("/tasks", "alex", "POST", { ...input, phase: "Blocked" })).status, 400);
  assert.equal((await call("/tasks", "alex", "POST", { ...input, phase: "Unknown" })).status, 400);
  for (const phase of ["Not started", "In progress", "Blocked", "Done"]) {
    const created = await call<{ id: string }>("/tasks", "alex", "POST", {
      ...input,
      phase,
      blocker: "Waiting for review",
    });
    assert.equal(created.status, 201);
    const detail = await call<{
      task: {
        phase: string;
        blocker: string;
        completed_by: string | null;
        completed_at: string | null;
      };
      activity: { message: string }[];
    }>(`/tasks/${created.data.id}`, "alex");
    assert.equal(detail.data.task.phase, phase);
    assert.equal(detail.data.task.blocker, phase === "Blocked" ? "Waiting for review" : "");
    assert.equal(detail.data.task.completed_by, phase === "Done" ? "alex" : null);
    assert.equal(detail.data.task.completed_at !== null, phase === "Done");
    assert(detail.data.activity.some((item) => item.message.includes(`Created task in ${phase}.`)));
  }

  });
});

test("deadline escalation alerts reporting managers up the tree, never the assignee themselves", async () => {
  return db.runInContext(async () => {
  await refreshInbox(db, "Asia/Kolkata", new Date("2026-12-01T04:30:00Z"));
  const overdueOwned = (await db
    .prepare(
      "SELECT id,project_id FROM tasks WHERE owner_id='leo' AND phase!='Done' AND due_date<'2026-12-01'",
    )
    .all()) as { id: string; project_id: string }[];
  assert(overdueOwned.length, "Seed data must include overdue work owned by leo for this test");
  interface Escalation {
    taskId: string;
    ownerId: string;
    ownerName: string;
  }
  interface Notice {
    kind: string;
    project_id: string;
    escalations: Escalation[];
  }
  const leoInbox = (await call<{ notifications: Notice[] }>("/inbox", "leo")).data.notifications;
  assert(
    !leoInbox.some((n) => n.kind === "escalation"),
    "An assignee must never receive an escalation notice about their own overdue work",
  );
  const alexInbox = (await call<{ notifications: Notice[] }>("/inbox", "alex")).data.notifications;
  const orionEscalation = alexInbox.find(
    (n) => n.kind === "escalation" && n.project_id === "orion",
  );
  assert(orionEscalation, "Leo's direct manager must be escalated about his overdue Orion work");
  assert(
    orionEscalation!.escalations.some((e) => e.ownerId === "leo" && e.ownerName === "Leo Martin"),
  );
  const ceoInbox = (await call<{ notifications: Notice[] }>("/inbox", "ceo")).data.notifications;
  assert(
    ceoInbox.some(
      (n) =>
        n.kind === "escalation" &&
        n.project_id === "orion" &&
        n.escalations.some((e) => e.ownerId === "leo"),
    ),
    "The escalation must reach every ancestor up the reporting tree, not only the direct manager",
  );
  const task = (await db.prepare("SELECT id,version FROM tasks WHERE id=?").get(overdueOwned[0]!.id))!;
  assert.equal(
    (
      await call(`/tasks/${task.id}`, "leo", "PATCH", {
        phase: "Done",
        version: Number(task.version),
      })
    ).status,
    200,
  );
  await refreshInbox(db, "Asia/Kolkata", new Date("2026-12-01T04:30:00Z"));

  });
});
test("overdue reminders reach assignees and managers separately and clear when resolved", async () => {
  return db.runInContext(async () => {
  const project = await call<{ id: string }>("/projects", "alex", "POST", {
    name: "Reminder project", owner_id: "alex", due_date: "2027-01-01",
  });
  const create = (title: string, due_date: string) => call<{ id: string }>("/tasks", "alex", "POST", {
    title, project_id: project.data.id, owner_id: "leo", due_date,
  });
  const first = await create("Own overdue reminder", "2026-01-01");
  const future = await create("Not yet overdue", "2027-01-01");
  const inbox = async (user: string) => (await call<{ notifications: {
    id: string; project_id: string; kind: string; read_at: string | null;
    reminders: { taskId: string; title: string; dueDate: string }[];
    escalations: { taskId: string }[];
  }[] }>("/inbox", user)).data.notifications;
  const own = (await inbox("leo")).find((n) => n.project_id === project.data.id && n.kind === "reminder");
  assert(own);
  assert.deepEqual(own.reminders.map((t) => t.taskId), [first.data.id]);
  assert.equal(own.reminders[0]?.dueDate, "2026-01-01");
  assert(!(await inbox("nina")).some((n) => n.project_id === project.data.id));
  assert((await inbox("alex")).some((n) => n.project_id === project.data.id && n.kind === "escalation" && n.escalations.some((t) => t.taskId === first.data.id)));
  assert(!(await inbox("alex")).some((n) => n.project_id === project.data.id && n.kind === "reminder"));
  assert.equal((await call(`/inbox/${own.id}`, "leo", "PATCH")).status, 200);
  assert((await inbox("leo")).find((n) => n.id === own.id)?.read_at);
  assert.equal((await call(`/tasks/${future.data.id}`, "alex", "PATCH", { version: 1, due_date: "2026-01-02" })).status, 200);
  const reopened = (await inbox("leo")).find((n) => n.project_id === project.data.id && n.kind === "reminder");
  assert.equal(reopened?.read_at, null);
  assert.equal(reopened?.reminders.length, 2);
  assert.equal((await call(`/tasks/${first.data.id}`, "leo", "PATCH", { version: 1, phase: "Done" })).status, 200);
  assert.deepEqual((await inbox("leo")).find((n) => n.kind === "reminder" && n.project_id === project.data.id)?.reminders.map((t) => t.taskId), [future.data.id]);
  assert.equal((await call(`/tasks/${future.data.id}`, "alex", "PATCH", { version: 2, due_date: "2027-01-01" })).status, 200);
  assert(!(await inbox("leo")).some((n) => n.kind === "reminder" && n.project_id === project.data.id));
  assert(!(await inbox("alex")).some((n) => n.kind === "escalation" && n.project_id === project.data.id));

  });
});
test("tasks due today or tomorrow raise a due-soon notice for their assignee only", async () => {
  return db.runInContext(async () => {
  const project = await call<{ id: string }>("/projects", "alex", "POST", {
    name: "Due soon project", owner_id: "alex", due_date: "2099-01-01",
  });
  // Tomorrow relative to the fixed test clock (2026-12-01 in Asia/Kolkata).
  const date = "2026-12-02";
  const task = await call<{ id: string }>("/tasks", "alex", "POST", {
    title: "Ship tomorrow", project_id: project.data.id, owner_id: "leo", due_date: date,
  });
  await call("/tasks", "alex", "POST", {
    title: "Far away", project_id: project.data.id, owner_id: "leo", due_date: "2099-01-01",
  });
  const inbox = async (user: string) => (await call<{ notifications: {
    project_id: string; kind: string; dueSoon: { taskId: string; dueDate: string }[];
  }[] }>("/inbox", user)).data.notifications.filter((n) => n.project_id === project.data.id && n.kind === "due_soon");
  assert.deepEqual((await inbox("leo"))[0]?.dueSoon.map((t) => [t.taskId, t.dueDate]), [[task.data.id, date]]);
  assert.equal((await inbox("alex")).length, 0);
  assert.equal((await call(`/tasks/${task.data.id}`, "leo", "PATCH", { version: 1, phase: "Done" })).status, 200);
  assert.equal((await inbox("leo")).length, 0);

  });
});
test("each accepted reporting parent receives escalation without notifying unrelated accounts", async () => {
  return db.runInContext(async () => {
  (await db.prepare("INSERT INTO reporting_links(user_id,manager_id,created_at) VALUES (?,?,?)").run("leo", "priya", "2026-01-01"));
  try {
    const project = await call<{ id: string }>("/projects", "alex", "POST", { name: "Multi-manager alert", owner_id: "alex", due_date: "2027-01-01" });
    const task = await call<{ id: string }>("/tasks", "alex", "POST", { title: "Shared report overdue", project_id: project.data.id, owner_id: "leo", due_date: "2026-01-01" });
    for (const manager of ["alex", "priya", "ceo"]) {
      const inbox = (await call<{ notifications: { kind: string; project_id: string; escalations: { taskId: string }[] }[] }>("/inbox", manager)).data;
      assert(inbox.notifications.some((n) => n.kind === "escalation" && n.project_id === project.data.id && n.escalations.some((e) => e.taskId === task.data.id)));
    }
    const unrelated = (await call<{ notifications: { project_id: string }[] }>("/inbox", "nina")).data;
    assert(!unrelated.notifications.some((n) => n.project_id === project.data.id));
  } finally {
    (await db.prepare("DELETE FROM reporting_links WHERE user_id='leo' AND manager_id='priya'").run());
  }

  });
});
test("overdue reminder push uses a generic message and respects preferences", async () => {
  return db.runInContext(async () => {
  const isolatedFixture = await createTestDatabase();
  const isolated = isolatedFixture.db;
  const oldSetting = process.env.PUSH_ENABLED;
  const originalFetch = globalThis.fetch;
  const bodies: string[] = [];
  try {
    await isolated.runInContext(async () => {
    await seedDatabase(isolated, password);
    process.env.PUSH_ENABLED = "true";
    const now = today("Asia/Kolkata");
    (await isolated.prepare("UPDATE tasks SET due_date='2000-01-01',phase='Not started' WHERE id='OR-024'").run());
    (await isolated.prepare("UPDATE preferences SET push=1,urgent=1,quiet_start='00:00',quiet_end='00:00' WHERE user_id='leo'").run());
    (await isolated.prepare("INSERT INTO devices(token,user_id) VALUES (?,?)").run("ExpoPushToken[test-device]", "leo"));
    await refreshInbox(isolated, "Asia/Kolkata");
    (await isolated.prepare("UPDATE notifications SET push_sent=1 WHERE kind<>'reminder' OR user_id<>'leo' OR substr(created_at,1,10)<>?").run(now));
    globalThis.fetch = async (_url, init) => {
      bodies.push(String(init?.body));
      return new Response(JSON.stringify({ data: [{ status: "ok" }] }), { status: 200 });
    };
    await deliverPush(isolated, "Asia/Kolkata");
    assert(bodies.some((body) => body.includes("You have overdue tasks.")));
    assert(bodies.every((body) => !body.includes("OR-024")));
    const count = bodies.length;
    await deliverPush(isolated, "Asia/Kolkata");
    assert.equal(bodies.length, count);
    (await isolated.prepare("UPDATE notifications SET push_sent=0 WHERE kind='reminder' AND user_id='leo' AND project_id='orion'").run());
    (await isolated.prepare("UPDATE preferences SET urgent=0 WHERE user_id='leo'").run());
    await deliverPush(isolated, "Asia/Kolkata");
    assert.equal(bodies.length, count);
    (await isolated.prepare("UPDATE preferences SET urgent=1,muted_projects='[\"orion\"]' WHERE user_id='leo'").run());
    await deliverPush(isolated, "Asia/Kolkata");
    assert.equal(bodies.length, count);
    });
  } finally {
    globalThis.fetch = originalFetch;
    if (oldSetting === undefined) delete process.env.PUSH_ENABLED;
    else process.env.PUSH_ENABLED = oldSetting;
    await isolatedFixture.close();
  }

  });
});
test("accepted delegate access opens the other person's reporting tree", async () => {
  return db.runInContext(async () => {
  const headWorkspace = (await call<{ user: { id: string }; people: { id: string }[] }>("/workspace", "ceo")).data;
  assert.equal(headWorkspace.user.id, "ceo");
  assert.equal((await call("/delegates", "ceo", "POST", { identity: "folk.guide" })).status, 201);
  assert.equal((await call("/impersonate", "alex", "POST", { personId: "ceo" })).status, 403);
  assert.equal((await call("/delegates/requests/ceo", "alex", "POST", { accept: true })).status, 200);
  const guideWorkspace = await call<{
    delegation: { myDelegates: { id: string }[]; delegatedToMe: { id: string }[] };
  }>("/workspace", "alex");
  assert(
    guideWorkspace.data.delegation.delegatedToMe.some((p) => p.id === "ceo"),
    "An accepted invitation must allow viewing the sender's workspace",
  );
  assert.equal(
    (await call("/impersonate", "leo", "POST", { personId: "ceo" })).status,
    403,
    "An account without accepted access must not be able to impersonate anyone",
  );
  const start = await call<{
    token: string;
    user: { id: string; role: string };
    actualUser: { id: string };
  }>("/impersonate", "alex", "POST", { personId: "ceo" });
  assert.equal(start.status, 200);
  assert.equal(start.data.user.id, "ceo");
  assert.equal(start.data.actualUser.id, "alex");
  const impersonatedToken = start.data.token;
  const asHead = await fetch(`${base}/api/workspace`, {
    headers: { Authorization: `Bearer ${impersonatedToken}` },
  });
  const headData = (await asHead.json()) as {
    user: { id: string; role: string };
    actualUser: { id: string };
    impersonating: boolean;
    people: { id: string }[];
  };
  assert.equal(headData.user.role, "ceo");
  assert.equal(headData.actualUser.id, "alex");
  assert.equal(headData.impersonating, true);
  assert.deepEqual(headData.people.map((person) => person.id).sort(), headWorkspace.people.map((person) => person.id).sort());
  const nested = await fetch(`${base}/api/impersonate`, {
    method: "POST",
    headers: { Authorization: `Bearer ${impersonatedToken}`, "Content-Type": "application/json" },
    body: JSON.stringify({ personId: "jordan" }),
  });
  assert.equal(nested.status, 400, "Impersonation sessions must not be able to chain further");
  const ownDeviceToken = "ExponentPushToken[alex-device-keep]";
  await call("/devices", "alex", "POST", { token: ownDeviceToken });
  const stop = await fetch(`${base}/api/logout`, {
    method: "POST",
    headers: { Authorization: `Bearer ${impersonatedToken}` },
  });
  assert.equal(stop.status, 200);
  const afterStop = await fetch(`${base}/api/workspace`, {
    headers: { Authorization: `Bearer ${impersonatedToken}` },
  });
  assert.equal(afterStop.status, 401, "The impersonation token must be revoked after stopping");
  assert.equal(
    (await call("/workspace", "alex")).status,
    200,
    "Ending an impersonation session must not sign the real account out of its own session",
  );
  const devices = (await db.prepare("SELECT COUNT(*)::int AS n FROM devices WHERE user_id='alex'").get());
  assert.equal(
    devices?.n,
    1,
    "Stopping an impersonation session must never wipe the real account's own devices",
  );

  });
});
test("viewers request access to a user's tree and only the owner can approve", async () => {
  return db.runInContext(async () => {
  const request = (identity: string) => call("/delegates/access-requests", "leo", "POST", { identity });
  assert.equal((await request("missing@example.com")).status, 404);
  assert.equal((await request("folk.member")).status, 400);
  assert.equal((await request("FOLK.GUIDE")).status, 201);
  const incoming = await call<{ delegation: { incomingAccessRequests: { id: string }[] } }>("/workspace", "alex");
  assert(incoming.data.delegation.incomingAccessRequests.some((p) => p.id === "leo"));
  const outgoing = await call<{ delegation: { outgoingAccessRequests: { id: string }[] } }>("/workspace", "leo");
  assert(outgoing.data.delegation.outgoingAccessRequests.some((p) => p.id === "alex"));
  assert.equal((await call("/impersonate", "leo", "POST", { personId: "alex" })).status, 403);
  assert.equal((await call("/delegates/access-requests/leo", "ceo", "POST", { accept: true })).status, 404);
  assert.equal((await call("/delegates/access-requests/leo", "alex", "POST", { accept: false })).status, 200);
  assert.equal((await call("/impersonate", "leo", "POST", { personId: "alex" })).status, 403);
  assert.equal((await request("folk.guide")).status, 201);
  assert.equal((await call("/delegates/access-requests/alex", "leo", "DELETE")).status, 200);
  assert.equal((await call("/delegates/access-requests/leo", "alex", "POST", { accept: true })).status, 404);
  assert.equal((await request("alex@orbit.demo")).status, 201);
  assert.equal((await call("/delegates", "alex", "POST", { identity: "folk.member" })).status, 201);
  assert.equal((await call("/delegates/access-requests/leo", "alex", "POST", { accept: true })).status, 200);
  assert.equal((await call("/delegates/requests/alex", "leo", "POST", { accept: true })).status, 404);
  const expected = (await call<Workspace>("/workspace", "alex")).data;
  const switched = await call<{ token: string }>("/impersonate", "leo", "POST", { personId: "alex" });
  assert.equal(switched.status, 200);
  const response = await fetch(`${base}/api/workspace`, { headers: { Authorization: `Bearer ${switched.data.token}` } });
  const actual = await response.json() as Workspace & { user: { id: string }; actualUser: { id: string } };
  assert.equal(actual.user.id, "alex");
  assert.equal(actual.actualUser.id, "leo");
  assert.deepEqual(actual.people.map((p) => p.id).sort(), expected.people.map((p) => p.id).sort());
  assert.deepEqual(actual.tasks.map((t) => t.id).sort(), expected.tasks.map((t) => t.id).sort());
  assert.equal((await call("/delegates/leo", "alex", "DELETE")).status, 200);
  assert.equal((await fetch(`${base}/api/workspace`, { headers: { Authorization: `Bearer ${switched.data.token}` } })).status, 401);

  });
});

test("only a person's own real identity can manage who may view their workspace on their behalf", async () => {
  return db.runInContext(async () => {
  assert.equal((await call("/delegates", "leo", "POST", { identity: "missing@example.com" })).status, 404);
  assert.equal((await call("/delegates", "leo", "POST", { identity: "folk.member" })).status, 400);
  assert.equal((await call("/delegates", "leo", "POST", { identity: "FOLK.HEAD" })).status, 201);
  assert.equal((await call("/delegates/requests/leo", "ceo", "POST", { accept: false })).status, 200);
  assert.equal((await call("/impersonate", "ceo", "POST", { personId: "leo" })).status, 403);
  assert.equal((await call("/delegates", "leo", "POST", { identity: "folk.head" })).status, 201);
  assert.equal((await call("/delegates/requests/ceo", "leo", "DELETE")).status, 200);
  assert.equal((await call("/delegates/requests/leo", "ceo", "POST", { accept: true })).status, 404);
  assert.equal(
    (await call("/delegates", "leo", "POST", { identity: "ceo@orbit.demo" })).status,
    201,
    "Leo can invite another user",
  );
  assert.equal((await call("/impersonate", "ceo", "POST", { personId: "leo" })).status, 403);
  assert.equal((await call("/delegates/requests/leo", "alex", "POST", { accept: true })).status, 404);
  assert.equal((await call("/delegates/requests/leo", "ceo", "POST", { accept: true })).status, 200);
  const start = await call<{ token: string }>("/impersonate", "ceo", "POST", { personId: "leo" });
  assert.equal(start.status, 200);
  const asLeo = await fetch(`${base}/api/workspace`, {
    headers: { Authorization: `Bearer ${start.data.token}` },
  });
  const perspective = await asLeo.json() as { user: { id: string }; people: { id: string }[] };
  assert.equal(perspective.user.id, "leo");
  assert.deepEqual(perspective.people.map((person) => person.id), ["leo"]);
  const whileImpersonating = await fetch(`${base}/api/delegates`, {
    method: "POST",
    headers: { Authorization: `Bearer ${start.data.token}`, "Content-Type": "application/json" },
    body: JSON.stringify({ personId: "jordan" }),
  });
  assert.equal(
    whileImpersonating.status,
    403,
    "Delegate management must be blocked while viewing someone else's workspace",
  );
  assert.equal(
    (await call("/delegates/ceo", "leo", "DELETE")).status,
    200,
    "Leo must be able to revoke delegate access he previously granted",
  );
  const revoked = await fetch(`${base}/api/workspace`, {
    headers: { Authorization: `Bearer ${start.data.token}` },
  });
  assert.equal(revoked.status, 401);
  assert.equal(
    (await call("/impersonate", "ceo", "POST", { personId: "leo" })).status,
    403,
    "Revoked delegate access must no longer allow impersonation",
  );

  });
});
async function freshLogins() {
  for (const id of ["ceo", "maya", "alex", "leo", "nina", "priya", "jordan"]) {
    if ((await call("/workspace", id)).status === 200) continue;
    const login = await call<{ token: string }>("/login", undefined, "POST", { email: `${id}@orbit.demo`, password });
    assert.equal(login.status, 200);
    tokens[id] = login.data.token;
  }
}
test("tasks can be deleted only inside the caller's scope", async () => {
  await freshLogins();
  return db.runInContext(async () => {
    const project = await call<{ id: string }>("/projects", "alex", "POST", {
      name: "Deletion project", owner_id: "alex", due_date: "2026-12-20",
    });
    assert.equal(project.status, 201);
    const task = await call<{ id: string }>("/tasks", "alex", "POST", {
      title: "Disposable task", project_id: project.data.id, owner_id: "leo", due_date: "2026-12-10",
    });
    assert.equal(task.status, 201);
    await call(`/tasks/${task.data.id}/comments`, "leo", "POST", { message: "Context" });
    assert.equal((await call(`/tasks/${task.data.id}`, "jordan", "DELETE")).status, 404);
    assert.equal((await call(`/tasks/${task.data.id}`, "alex", "DELETE")).status, 200);
    assert.equal((await call(`/tasks/${task.data.id}`, "alex")).status, 404);
    assert.equal((await call(`/tasks/${task.data.id}`, "alex", "DELETE")).status, 404);
    const activity = await db.prepare("SELECT count(*)::int AS n FROM activity WHERE task_id=?").get(task.data.id);
    assert.equal(activity?.n, 0);
  });
});
test("projects can be renamed, rescheduled and deleted with their tasks", async () => {
  await freshLogins();
  return db.runInContext(async () => {
    const project = await call<{ id: string }>("/projects", "alex", "POST", {
      name: "Editable project", owner_id: "alex", due_date: "2026-12-20",
    });
    const task = await call<{ id: string }>("/tasks", "alex", "POST", {
      title: "Child task", project_id: project.data.id, owner_id: "nina", due_date: "2026-12-10",
    });
    assert.equal(task.status, 201);
    const path = `/projects/${project.data.id}`;
    assert.equal((await call(path, "maya", "PATCH", { name: "Renamed project", due_date: "2027-01-15" })).status, 200);
    assert.equal((await call(path, "leo", "PATCH", { name: "Not allowed" })).status, 404);
    assert.equal((await call(path, "maya", "PATCH", {})).status, 400);
    assert.equal((await call(path, "maya", "PATCH", { phase: "Done" })).status, 404);
    const ws = await call<{ projects: { id: string; name: string; due_date: string; phase: string }[] }>("/workspace", "alex");
    const updated = ws.data.projects.find((p) => p.id === project.data.id);
    assert.equal(updated?.name, "Renamed project");
    assert.equal(updated?.due_date, "2027-01-15");
    assert.equal(updated?.phase, "Not started");
    assert.equal((await call(path, "jordan", "DELETE")).status, 404);
    assert.equal((await call(path, "nina", "DELETE")).status, 404);
    assert.equal((await call(path, "maya", "DELETE")).status, 200);
    assert.equal((await call(`/tasks/${task.data.id}`, "alex")).status, 404);
    const after = await call<{ projects: { id: string }[] }>("/workspace", "alex");
    assert(!after.data.projects.some((p) => p.id === project.data.id));
  });
});
test("teams are scoped to the creator's branch and keep hidden members on edit", async () => {
  await freshLogins();
  return db.runInContext(async () => {
    type Team = { id: string; name: string; member_ids: string[]; manageable: boolean };
    const teams = async (user: string) =>
      (await call<{ teams: Team[] }>("/workspace", user)).data.teams;
    assert.equal((await call("/teams", "jordan", "POST", { name: "Bad", member_ids: ["alex"] })).status, 404);
    assert.equal((await call("/teams", "maya", "POST", { name: "x", member_ids: [] })).status, 400);
    const created = await call<{ id: string }>("/teams", "maya", "POST", {
      name: "Platform squad", member_ids: ["alex", "priya", "alex"],
    });
    assert.equal(created.status, 201);
    const id = created.data.id;
    const mine = (await teams("maya")).find((t) => t.id === id);
    assert.deepEqual(mine?.member_ids.sort(), ["alex", "priya"]);
    assert.equal(mine?.manageable, true);
    const asMember = (await teams("alex")).find((t) => t.id === id);
    assert.deepEqual(asMember?.member_ids, ["alex"]);
    assert.equal(asMember?.manageable, false);
    assert(!(await teams("jordan")).some((t) => t.id === id));
    assert.equal((await call(`/teams/${id}`, "alex", "PATCH", { name: "Mine now" })).status, 403);
    assert.equal((await call(`/teams/${id}`, "jordan", "DELETE")).status, 404);
    assert.equal((await call(`/teams/${id}`, "ceo", "PATCH", { member_ids: ["alex", "priya", "jordan"] })).status, 200);
    assert.equal((await call(`/teams/${id}`, "maya", "PATCH", { name: "Core squad", member_ids: ["alex"] })).status, 200);
    const company = (await teams("ceo")).find((t) => t.id === id);
    assert.equal(company?.name, "Core squad");
    assert.deepEqual(company?.member_ids.sort(), ["alex", "jordan"]);
    assert.equal((await call(`/teams/${id}`, "maya", "DELETE")).status, 200);
    assert(!(await teams("ceo")).some((t) => t.id === id));
  });
});
