import { test } from "node:test";
import assert from "node:assert/strict";
import { execFile } from "node:child_process";
import { promisify } from "node:util";
import { fileURLToPath } from "node:url";
import { createTestDatabase } from "./postgres-test-helpers.ts";
import { openRuntimeDatabase } from "../models/runtime-database.ts";

const exec = promisify(execFile);
test("PostgreSQL CLI provisions reporting users, persists data, and checks connectivity", async () => {
  const fixture = await createTestDatabase();
  const env: NodeJS.ProcessEnv = { ...process.env, DATABASE_URL: fixture.url, ORBIT_NEW_USER_PASSWORD: "test-password-123", SEED_DEMO: "false" };
  delete env.VERCEL;
  const run = (name: string, args: string[] = []) => exec(
    process.execPath, [fileURLToPath(new URL(`../cli/${name}.js`, import.meta.url)), ...args], { env },
  );
  try {
    assert.match((await run("check-database")).stdout, /connection and schema are ready/);
    await run("create-user", ["--name", "Parent User", "--email", "parent@example.com",
      "--role", "employee", "--title", "Engineer", "--team", "Engineering"]);
    await run("create-user", ["--name", "Child User", "--email", "child@example.com",
      "--role", "employee", "--title", "Engineer", "--team", "Engineering", "--manager", "parent@example.com"]);
    await assert.rejects(run("create-user", ["--name", "Bad User", "--email", "bad@example.com",
      "--title", "Engineer", "--team", "Engineering", "--manager", "missing@example.com"]));
    const second = await openRuntimeDatabase(fixture.url, { seed: false });
    try {
      const rows = await second.runInContext(() => second.prepare(
        "SELECT child.email,parent.email AS parent FROM users child LEFT JOIN users parent ON parent.id=child.parent_id ORDER BY child.email",
      ).all());
      assert.deepEqual(rows.map(({ email, parent }) => ({ email, parent })), [
        { email: "child@example.com", parent: "parent@example.com" },
        { email: "parent@example.com", parent: null },
      ]);
    } finally { await second.close(); }
    env.SEED_DEMO = "true";
    await assert.rejects(run("setup-demo"), /non-demo accounts/);
  } finally { await fixture.close(); }
});

test("demo setup seeds PostgreSQL and rotates credentials", async () => {
  const fixture = await createTestDatabase();
  const env: NodeJS.ProcessEnv = { ...process.env, DATABASE_URL: fixture.url, SEED_DEMO: "true" };
  delete env.VERCEL;
  try {
    const script = fileURLToPath(new URL("../cli/setup-demo.js", import.meta.url));
    await exec(process.execPath, [script], { env });
    const first = await fixture.db.runInContext(() => fixture.db.prepare("SELECT password_hash FROM users WHERE id='ceo'").get());
    await exec(process.execPath, [script], { env });
    const second = await fixture.db.runInContext(() => fixture.db.prepare("SELECT password_hash FROM users WHERE id='ceo'").get());
    assert(first?.password_hash && second?.password_hash && first.password_hash !== second.password_hash);
  } finally { await fixture.close(); }
});
