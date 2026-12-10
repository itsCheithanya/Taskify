import { test } from "node:test";
import assert from "node:assert/strict";
import { randomBytes } from "node:crypto";
import pg from "pg";
import { createApp } from "../routes/app.ts";
import { openRuntimeDatabase } from "../models/runtime-database.ts";
import { deliverPush, refreshInbox } from "../services/notifications.ts";
import { postgresSchema, postgresTeamsSchema } from "../models/postgres-schema.ts";

const connectionString = process.env.POSTGRES_TEST_URL;
if (!connectionString) throw new Error("POSTGRES_TEST_URL is required for PostgreSQL API tests.");
test("PostgreSQL runtime handles concurrent requests, reporting, tasks and notifications", async () => {
  const schema = `orbit_runtime_${randomBytes(8).toString("hex")}`;
  const admin = new pg.Client({ connectionString });
  await admin.connect();
  await admin.query(`CREATE SCHEMA "${schema}"`);
  const original = process.env.DATABASE_URL;
  const url = new URL(connectionString!);
  url.searchParams.set("options", `-c search_path=${schema}`);
  process.env.DATABASE_URL = url.toString();
  let store: Awaited<ReturnType<typeof openRuntimeDatabase>> | undefined;
  let app: Awaited<ReturnType<typeof createApp>> | undefined;
  try {
    store = await openRuntimeDatabase();
    app = await createApp(store, { now: () => new Date("2026-12-01T04:30:00Z") });
    await app.listen(0, "127.0.0.1");
    const address = app.getHttpServer().address();
    assert(address && typeof address !== "string");
    const base = `http://127.0.0.1:${address.port}/api`;
    const call = async (path: string, method = "GET", body?: unknown, token?: string) => {
      const response = await fetch(base + path, {
        method,
        headers: { "Content-Type": "application/json", ...(token ? { Authorization: `Bearer ${token}` } : {}) },
        ...(body === undefined ? {} : { body: JSON.stringify(body) }),
      });
      return { status: response.status, data: await response.json() as any };
    };
    const password = "test-password-123";
    const account = (name: string) => ({ name, email: `${name}@example.com`, password, title: "Engineer", team: "Team" });
    const duplicate = await Promise.all([
      call("/signup", "POST", account("duplicate")),
      call("/signup", "POST", account("duplicate")),
    ]);
    assert.deepEqual(duplicate.map((r) => r.status).sort(), [201, 409]);
    for (const name of ["parent", "second", "child", "cycleone", "cycletwo"]) {
      assert.equal((await call("/signup", "POST", account(name))).status, 201);
    }
    const users: Record<string, { token: string; id: string }> = {};
    for (const name of ["parent", "second", "child", "cycleone", "cycletwo"]) {
      const login = await call("/login", "POST", { email: `${name}@example.com`, password });
      assert.equal(login.status, 200);
      users[name] = { token: login.data.token, id: login.data.user.id };
    }
    const parent = users.parent!, second = users.second!, child = users.child!;
    for (const manager of ["parent", "second"]) {
      assert.equal((await call("/reporting/requests", "POST", { email: `${manager}@example.com` }, child.token)).status, 201);
      assert.equal((await call(`/reporting/requests/${child.id}`, "POST", { accept: true }, users[manager]!.token)).status, 200);
    }
    const project = await call("/projects", "POST", {
      name: "Team project", owner_id: child.id, due_date: "2030-01-01",
    }, parent.token);
    assert.equal(project.status, 201);
    const created = await call("/tasks", "POST", {
      title: "Shared task", owner_id: child.id, project_id: project.data.id, due_date: "2020-01-01",
    }, parent.token);
    assert.equal(created.status, 201);
    const workspace = await call("/workspace", "GET", undefined, second.token);
    assert.equal(workspace.status, 200);
    assert(workspace.data.people.some((p: { id: string }) => p.id === child.id));
    assert(workspace.data.tasks.some((t: { id: string }) => t.id === created.data.id));
    const edits = await Promise.all([
      call(`/tasks/${created.data.id}`, "PATCH", { title: "Edit one", version: 1 }, parent.token),
      call(`/tasks/${created.data.id}`, "PATCH", { title: "Edit two", version: 1 }, parent.token),
    ]);
    assert.deepEqual(edits.map((r) => r.status).sort(), [200, 409]);
    const inbox = await call("/inbox", "GET", undefined, second.token);
    assert.equal(inbox.status, 200);
    assert(inbox.data.notifications.length > 0);
    const one = users.cycleone!, two = users.cycletwo!;
    assert.equal((await call("/reporting/requests", "POST", { email: "cycletwo@example.com" }, one.token)).status, 201);
    assert.equal((await call("/reporting/requests", "POST", { email: "cycleone@example.com" }, two.token)).status, 201);
    const cycles = await Promise.all([
      call(`/reporting/requests/${one.id}`, "POST", { accept: true }, two.token),
      call(`/reporting/requests/${two.id}`, "POST", { accept: true }, one.token),
    ]);
    assert.deepEqual(cycles.map((r) => r.status).sort(), [200, 400]);

    let release!: () => void;
    let acquired!: () => void;
    const started = new Promise<void>((resolve) => { acquired = resolve; });
    const wait = new Promise<void>((resolve) => { release = resolve; });
    const first = store.runExclusive("notifications", async () => { acquired(); await wait; });
    await started;
    assert.equal(await store.runExclusive("notifications", async () => assert.fail("overlapping job")), false);
    release();
    assert.equal(await first, true);
    assert.equal(await store.runExclusive("notifications", async () => {
      await refreshInbox(store!, "Asia/Kolkata");
      await deliverPush(store!, "Asia/Kolkata");
    }), true);
    await assert.rejects(store.runInContext(async () => {
      await store!.exec("BEGIN");
      await store!.prepare("UPDATE users SET name=? WHERE id=?").run("Uncommitted", child.id);
      throw new Error("cancelled");
    }), /cancelled/);
    assert.equal(await store.runInContext(async () => {
      const row = await store!.prepare("SELECT name FROM users WHERE id=?").get(child.id);
      return row?.name;
    }), "child");
  } finally {
    await app?.close();
    await store?.close();
    if (original === undefined) delete process.env.DATABASE_URL;
    else process.env.DATABASE_URL = original;
    await admin.query(`DROP SCHEMA "${schema}" CASCADE`);
    await admin.end();
  }
});

test("PostgreSQL URL is required and Vercel refuses demo seeding", async () => {
  const original = { VERCEL: process.env.VERCEL, DATABASE_URL: process.env.DATABASE_URL, SEED_DEMO: process.env.SEED_DEMO };
  try {
    process.env.VERCEL = "1";
    delete process.env.DATABASE_URL;
    await assert.rejects(openRuntimeDatabase(), /DATABASE_URL is required/);
    process.env.DATABASE_URL = "postgres://localhost/example";
    process.env.SEED_DEMO = "true";
    await assert.rejects(openRuntimeDatabase(), /does not permit SEED_DEMO/);
  } finally {
    for (const [key, value] of Object.entries(original)) {
      if (value === undefined) delete process.env[key];
      else process.env[key] = value;
    }
  }
});

test("unknown PostgreSQL versions and incomplete schemas are rejected without changes", async () => {
  const suffix = randomBytes(8).toString("hex");
  const versioned = `orbit_unknown_${suffix}`;
  const partial = `orbit_partial_${suffix}`;
  const admin = new pg.Client({ connectionString });
  const original = process.env.DATABASE_URL;
  await admin.connect();
  try {
    await admin.query(`CREATE SCHEMA "${versioned}"; CREATE SCHEMA "${partial}"`);
    await admin.query(`CREATE TABLE "${versioned}".orbit_schema_version(version INTEGER);
      INSERT INTO "${versioned}".orbit_schema_version VALUES (99);
      CREATE TABLE "${partial}".users(id TEXT)`);
    for (const [schema, expected] of [[versioned, /Unsupported PostgreSQL schema version/], [partial, /Unknown PostgreSQL schema/]] as const) {
      const url = new URL(connectionString!);
      url.searchParams.set("options", `-c search_path=${schema}`);
      process.env.DATABASE_URL = url.toString();
      await assert.rejects(openRuntimeDatabase(), expected);
    }
    assert.equal((await admin.query(`SELECT version FROM "${versioned}".orbit_schema_version`)).rows[0]?.version, 99);
    assert.equal((await admin.query(`SELECT count(*)::int AS n FROM "${partial}".users`)).rows[0]?.n, 0);
  } finally {
    if (original === undefined) delete process.env.DATABASE_URL;
    else process.env.DATABASE_URL = original;
    await admin.query(`DROP SCHEMA IF EXISTS "${versioned}" CASCADE; DROP SCHEMA IF EXISTS "${partial}" CASCADE`);
    await admin.end();
  }
});

test("existing v7 databases are upgraded to the current schema with teams and phone numbers", async () => {
  const schema = `orbit_upgrade_${randomBytes(8).toString("hex")}`;
  const admin = new pg.Client({ connectionString });
  const original = process.env.DATABASE_URL;
  await admin.connect();
  let store: Awaited<ReturnType<typeof openRuntimeDatabase>> | undefined;
  try {
    await admin.query(`CREATE SCHEMA "${schema}"; SET search_path TO "${schema}"`);
    await admin.query(postgresSchema);
    await admin.query(`CREATE TABLE orbit_schema_version (version INTEGER PRIMARY KEY CHECK (version = 7));
      INSERT INTO orbit_schema_version VALUES (7)`);
    const url = new URL(connectionString!);
    url.searchParams.set("options", `-c search_path=${schema}`);
    process.env.DATABASE_URL = url.toString();
    store = await openRuntimeDatabase();
    assert.equal((await admin.query("SELECT version FROM orbit_schema_version")).rows[0]?.version, 9);
    assert.equal((await admin.query("SELECT count(*)::int AS n FROM teams")).rows[0]?.n, 0);
    assert.equal((await admin.query("SELECT count(phone)::int AS n FROM users")).rows[0]?.n, 0);
    await store.close();
    store = await openRuntimeDatabase();
  } finally {
    await store?.close();
    if (original === undefined) delete process.env.DATABASE_URL;
    else process.env.DATABASE_URL = original;
    await admin.query(`DROP SCHEMA IF EXISTS "${schema}" CASCADE`);
    await admin.end();
  }
});

test("existing v8 databases keep their teams and gain phone numbers", async () => {
  const schema = `orbit_upgrade_${randomBytes(8).toString("hex")}`;
  const admin = new pg.Client({ connectionString });
  const original = process.env.DATABASE_URL;
  await admin.connect();
  let store: Awaited<ReturnType<typeof openRuntimeDatabase>> | undefined;
  try {
    await admin.query(`CREATE SCHEMA "${schema}"; SET search_path TO "${schema}"`);
    await admin.query(postgresSchema);
    await admin.query(postgresTeamsSchema);
    await admin.query(`INSERT INTO users(id,name,email,password_hash,role,title,team) VALUES ('u','U','u@x.io','h','employee','T','T');
      INSERT INTO teams VALUES ('t','Team','u','2026-01-01');
      CREATE TABLE orbit_schema_version (version INTEGER PRIMARY KEY CHECK (version = 8));
      INSERT INTO orbit_schema_version VALUES (8)`);
    const url = new URL(connectionString!);
    url.searchParams.set("options", `-c search_path=${schema}`);
    process.env.DATABASE_URL = url.toString();
    store = await openRuntimeDatabase();
    assert.equal((await admin.query("SELECT version FROM orbit_schema_version")).rows[0]?.version, 9);
    assert.equal((await admin.query("SELECT count(*)::int AS n FROM teams")).rows[0]?.n, 1);
    assert.equal((await admin.query("SELECT phone FROM users WHERE id='u'")).rows[0]?.phone, null);
  } finally {
    await store?.close();
    if (original === undefined) delete process.env.DATABASE_URL;
    else process.env.DATABASE_URL = original;
    await admin.query(`DROP SCHEMA IF EXISTS "${schema}" CASCADE`);
    await admin.end();
  }
});
