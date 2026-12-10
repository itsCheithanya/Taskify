import { after, before, test } from "node:test";
import assert from "node:assert/strict";
import type { INestApplication } from "@nestjs/common";
import { createApp } from "../routes/app.ts";
import { createTestDatabase } from "./postgres-test-helpers.ts";

const fixture = await createTestDatabase();
const db = fixture.db;
let app: INestApplication;
let base: string;
const password = "test-password-123";
const account = {
  name: "First Owner",
  email: "OWNER@example.com",
  password,
  title: "Owner",
  team: "Company",
};
async function post(path: string, body: unknown) {
  const response = await fetch(`${base}/api${path}`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });
  return { status: response.status, data: await response.json() as Record<string, unknown> };
}
before(async () => {
  delete process.env.SIGNUP_MANAGER_EMAIL;
  delete process.env.WEB_ORIGINS;
  app = await createApp(db);
  await app.listen(0, "127.0.0.1");
  const address = app.getHttpServer().address();
  assert(address && typeof address !== "string");
  base = `http://127.0.0.1:${address.port}`;
});
test("local browser preview is allowed without accepting arbitrary origins", async () => {
  return db.runInContext(async () => {
  for (const [origin, allowed] of [
    ["http://localhost:8083", true],
    ["http://localhost:9999", false],
  ] as const) {
    const response = await fetch(`${base}/api/signup`, {
      method: "OPTIONS",
      headers: {
        Origin: origin,
        "Access-Control-Request-Method": "POST",
        "Access-Control-Request-Headers": "content-type",
      },
    });
    assert.equal(response.headers.get("access-control-allow-origin"), allowed ? origin : null);
  }

  });
});
after(async () => {
  await app.close();
  await fixture.close();
});
test("signup validates email and password without a registration code", async () => {
  return db.runInContext(async () => {
  assert.equal((await post("/signup", { ...account, email: "invalid" })).status, 400);
  assert.equal((await post("/signup", { ...account, password: "short" })).status, 400);
  assert.equal((await db.prepare("SELECT COUNT(*)::int AS n FROM users").get())?.n, 0);

  });
});
test("first account is independent and can sign in", async () => {
  return db.runInContext(async () => {
  assert.equal((await post("/signup", account)).status, 201);
  const user = (await db.prepare("SELECT id,email,role,parent_id,password_hash FROM users").get())!;
  assert.equal(user.email, "owner@example.com");
  assert.equal(user.role, "employee");
  assert.equal(user.parent_id, null);
  assert.notEqual(user.password_hash, password);
  assert.equal((await db.prepare("SELECT COUNT(*)::int AS n FROM preferences WHERE user_id=?").get(String(user.id)))?.n, 1);
  const login = await post("/login", { email: "OWNER@example.com", password });
  assert.equal(login.status, 200);
  assert.equal(typeof login.data.token, "string");

  });
});
test("all subsequent accounts are independent and cannot choose a privileged role", async () => {
  return db.runInContext(async () => {
  const member = { ...account, name: "Member", email: "member@example.com", role: "ceo" };
  process.env.SIGNUP_MANAGER_EMAIL = "missing@example.com";
  assert.equal((await post("/signup", member)).status, 201);
  delete process.env.SIGNUP_MANAGER_EMAIL;
  assert.equal((await post("/signup", account)).status, 409);
  const user = (await db.prepare("SELECT id,role,parent_id FROM users WHERE email=?").get(member.email))!;
  assert.equal(user.role, "employee");
  assert.equal(user.parent_id, null);
  assert.equal((await db.prepare("SELECT COUNT(*)::int AS n FROM preferences WHERE user_id=?").get(String(user.id)))?.n, 1);
  const login = await post("/login", { email: member.email, password });
  assert.equal(login.status, 200);
  const workspace = await fetch(`${base}/api/workspace`, {
    headers: { Authorization: `Bearer ${String(login.data.token)}` },
  });
  assert.equal(workspace.status, 200);
  const data = await workspace.json() as { user: { role: string }; tasks: unknown[] };
  assert.equal(data.user.role, "employee");
  assert.deepEqual(data.tasks, []);
  process.env.SIGNUP_MANAGER_EMAIL = member.email;
  assert.equal((await post("/signup", { ...member, email: "another@example.com" })).status, 201);
  process.env.SIGNUP_MANAGER_EMAIL = "owner@example.com";
  assert.equal((await post("/signup", { ...member, email: "another2@example.com" })).status, 201);

  });
});

test("each new account can create projects and tasks without accessing another account", async () => {
  return db.runInContext(async () => {
  for (const email of ["owner@example.com", "member@example.com"]) {
    const login = await post("/login", { email, password });
    const token = String(login.data.token);
    const user = (await db.prepare("SELECT id FROM users WHERE email=?").get(email))!;
    const request = async (path: string, method: string, body?: unknown) => {
      const response = await fetch(`${base}/api${path}`, {
        method,
        headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" },
        ...(body === undefined ? {} : { body: JSON.stringify(body) }),
      });

      return { status: response.status, data: await response.json() as Record<string, unknown> };
    };
    const created = await request("/projects", "POST", {
      name: `${email} project`, owner_id: user.id, due_date: "2030-01-01",
    });
    assert.equal(created.status, 201);
    assert.equal((await request("/tasks", "POST", {
      title: "Personal task", owner_id: user.id, project_id: created.data.id, due_date: "2030-01-01",
    })).status, 201);
    const workspace = await request("/workspace", "GET");
    const people = workspace.data.people as { id: string }[];
    const tasks = workspace.data.tasks as { owner_id: string }[];
    assert.deepEqual(people.map((p) => p.id), [user.id]);
    assert.equal(tasks.length, 1);
    assert.equal(tasks[0]?.owner_id, user.id);
  }

  });
});

test("reporting trees depend on relationships, not legacy role", async () => {
  return db.runInContext(async () => {
  const parent = (await db.prepare("SELECT id FROM users WHERE email=?").get("owner@example.com"))!;
  const child = (await db.prepare("SELECT id FROM users WHERE email=?").get("member@example.com"))!;
  (await db.prepare("UPDATE users SET parent_id=? WHERE id=?").run(String(parent.id), String(child.id)));
  try {
    const login = await post("/login", { email: "owner@example.com", password });
    const response = await fetch(`${base}/api/workspace`, {
      headers: { Authorization: `Bearer ${String(login.data.token)}` },
    });
    const workspace = await response.json() as { people: { id: string }[]; tasks: { owner_id: string }[] };
    assert.deepEqual(workspace.people.map((person) => person.id).sort(), [parent.id, child.id].sort());
    assert(workspace.tasks.some((task) => task.owner_id === child.id));
  } finally {
    (await db.prepare("UPDATE users SET parent_id=NULL WHERE id=?").run(String(child.id)));
  }

  });
});

test("phone numbers are optional, validated and editable only by the account itself", async () => {
  return db.runInContext(async () => {
  const phoneAccount = { ...account, name: "Phone Owner", email: "phone@example.com" };
  assert.equal((await post("/signup", { ...phoneAccount, phone: "call me" })).status, 400);
  assert.equal((await post("/signup", { ...phoneAccount, phone: "+91 98765-43210" })).status, 201);
  const login = await post("/login", { email: phoneAccount.email, password });
  const call = async (path: string, method: string, body?: unknown) => {
    const response = await fetch(`${base}/api${path}`, {
      method,
      headers: { Authorization: `Bearer ${String(login.data.token)}`, "Content-Type": "application/json" },
      ...(body === undefined ? {} : { body: JSON.stringify(body) }),
    });
    return { status: response.status, data: await response.json() as { user: { phone: string | null } } };
  };
  assert.equal((await call("/workspace", "GET")).data.user.phone, "+919876543210");
  assert.equal((await call("/profile", "PUT", { phone: "12" })).status, 400);
  assert.equal((await call("/profile", "PUT", { phone: "(415) 555-0100" })).status, 200);
  assert.equal((await call("/workspace", "GET")).data.user.phone, "4155550100");
  assert.equal((await call("/profile", "PUT", { phone: "" })).status, 200);
  assert.equal((await call("/workspace", "GET")).data.user.phone, null);

  });
});
