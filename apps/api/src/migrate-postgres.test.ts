import { test } from "node:test";
import assert from "node:assert/strict";
import { randomBytes } from "node:crypto";
import { execFile } from "node:child_process";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { promisify } from "node:util";
import pg from "pg";
import { openDatabase, seedDatabase } from "./database.ts";

const connectionString = process.env.POSTGRES_TEST_URL;
const run = promisify(execFile);
const tables = [
  "users",
  "projects",
  "tasks",
  "sessions",
  "delegates",
  "delegate_requests",
  "impersonation_requests",
  "reporting_links",
  "reporting_requests",
  "activity",
  "preferences",
  "notifications",
  "devices",
] as const;

test("PostgreSQL importer copies data and rolls back on invalid input", {
  skip: !connectionString && "Set POSTGRES_TEST_URL to a disposable PostgreSQL test database.",
}, async () => {
  const directory = mkdtempSync(join(tmpdir(), "orbit-pg-migration-"));
  const path = join(directory, "fixture.db");
  const db = openDatabase(path);
  const client = new pg.Client({ connectionString });
  const prefix = `orbit_migration_test_${randomBytes(8).toString("hex")}`;
  const validSchema = `${prefix}_valid`;
  const invalidSchema = `${prefix}_invalid`;
  let connected = false;
  try {
    seedDatabase(db, "test-only-password-123");
    db.prepare("INSERT INTO sessions(token_hash,user_id,expires_at,impersonator_id) VALUES (?,?,?,?)")
      .run("test-token-hash", "ceo", "2030-01-01", "alex");
    db.prepare("INSERT INTO delegates(owner_id,delegate_id,created_at) VALUES (?,?,?)")
      .run("ceo", "alex", "2026-01-01");
    db.prepare("INSERT INTO devices(token,user_id) VALUES (?,?)").run("test-token", "ceo");
    db.prepare("INSERT INTO delegate_requests(owner_id,delegate_id,created_at) VALUES (?,?,?)")
      .run("ceo", "leo", "2026-01-01");
    db.prepare("INSERT INTO impersonation_requests(owner_id,delegate_id,created_at) VALUES (?,?,?)")
      .run("leo", "alex", "2026-01-01");
    db.prepare("INSERT INTO reporting_links(user_id,manager_id,created_at) VALUES (?,?,?)")
      .run("leo", "priya", "2026-01-01");
    db.prepare("INSERT INTO reporting_requests(user_id,manager_id,created_at) VALUES (?,?,?)")
      .run("leo", "jordan", "2026-01-01");
    db.prepare(
      `INSERT INTO notifications(id,user_id,project_id,kind,snapshot,scope_key,created_at,read_at,push_sent)
       VALUES (?,?,?,?,?,?,?,?,?)`,
    ).run("notice", "ceo", "orion", "brief", '{"test":true}', "scope", "2026-01-01", null, 1);
    await client.connect();
    connected = true;
    await client.query(`CREATE SCHEMA "${validSchema}"`);
    await client.query(`CREATE SCHEMA "${invalidSchema}"`);
    const migrate = (schema: string) => run(
      process.execPath,
      ["--experimental-strip-types", "src/migrate-postgres.ts"],
      {
        cwd: process.cwd(),
        env: {
          ...process.env,
          DATABASE_PATH: path,
          POSTGRES_MIGRATION_URL: connectionString,
          PGOPTIONS: `-c search_path=${schema}`,
        },
      },
    );
    await migrate(validSchema);
    for (const table of tables) {
      const columns = db.prepare(`PRAGMA table_info("${table}")`).all().map((c) => String(c.name));
      const normalize = (rows: Record<string, unknown>[]) =>
        rows.map((row) => JSON.stringify(columns.map((column) => row[column]))).sort();
      const sqliteRows = db.prepare(`SELECT * FROM "${table}"`).all();
      const postgresRows = (await client.query(`SELECT * FROM "${validSchema}"."${table}"`)).rows;
      assert.deepEqual(normalize(postgresRows), normalize(sqliteRows), table);
    }
    await assert.rejects(migrate(validSchema), /target schema is not empty/);

    db.exec("ALTER TABLE tasks ADD COLUMN extra_column TEXT");
    await assert.rejects(migrate(invalidSchema), /does not match the expected schema/);
    const result = await client.query<{ count: string }>(
      `SELECT count(*) FROM pg_class c JOIN pg_namespace n ON n.oid=c.relnamespace
       WHERE n.nspname=$1 AND c.relkind IN ('r','p','v','m','f','S')`,
      [invalidSchema],
    );
    assert.equal(result.rows[0]?.count, "0");

    db.exec("ALTER TABLE tasks DROP COLUMN extra_column");
    db.exec("PRAGMA foreign_keys=OFF");
    db.prepare("UPDATE tasks SET owner_id=? WHERE id=?").run("missing-user", "OR-024");
    await assert.rejects(migrate(invalidSchema), /foreign key violations/);
    const afterForeignKeyFailure = await client.query<{ count: string }>(
      `SELECT count(*) FROM pg_class c JOIN pg_namespace n ON n.oid=c.relnamespace
       WHERE n.nspname=$1 AND c.relkind IN ('r','p','v','m','f','S')`,
      [invalidSchema],
    );
    assert.equal(afterForeignKeyFailure.rows[0]?.count, "0");
  } finally {
    if (connected) {
      await client.query(`DROP SCHEMA IF EXISTS "${validSchema}" CASCADE`);
      await client.query(`DROP SCHEMA IF EXISTS "${invalidSchema}" CASCADE`);
      await client.end();
    }
    db.close();
    rmSync(directory, { recursive: true, force: true });
  }
});
