import { existsSync } from "node:fs";
import { DatabaseSync } from "node:sqlite";
import pg from "pg";

if (existsSync(".env")) process.loadEnvFile(".env");

const sourcePath = process.env.DATABASE_PATH;
const destination = process.env.POSTGRES_MIGRATION_URL;
if (!sourcePath || sourcePath === ":memory:" || !existsSync(sourcePath)) {
  throw new Error("DATABASE_PATH must point to an existing SQLite database.");
}
if (!destination) {
  throw new Error("POSTGRES_MIGRATION_URL must point to an empty PostgreSQL database.");
}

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

const schema = `
CREATE TABLE users (
  id TEXT PRIMARY KEY, name TEXT NOT NULL, email TEXT UNIQUE NOT NULL,
  password_hash TEXT NOT NULL, role TEXT NOT NULL CHECK(role IN ('ceo','manager','employee')),
  title TEXT NOT NULL, team TEXT NOT NULL,
  parent_id TEXT REFERENCES users(id) DEFERRABLE INITIALLY DEFERRED, username TEXT UNIQUE
);
CREATE TABLE projects (
  id TEXT PRIMARY KEY, name TEXT NOT NULL, owner_id TEXT NOT NULL REFERENCES users(id),
  branch_id TEXT NOT NULL REFERENCES users(id), due_date TEXT NOT NULL,
  phase TEXT NOT NULL DEFAULT 'Not started' CHECK(phase IN ('Done','In progress','Not started'))
);
CREATE TABLE tasks (
  id TEXT PRIMARY KEY, title TEXT NOT NULL, project_id TEXT NOT NULL REFERENCES projects(id),
  owner_id TEXT NOT NULL REFERENCES users(id),
  phase TEXT NOT NULL CHECK(phase IN ('Done','In progress','Not started','Blocked')),
  due_date TEXT NOT NULL, description TEXT NOT NULL DEFAULT '', blocker TEXT NOT NULL DEFAULT '',
  completed_at TEXT, completed_by TEXT REFERENCES users(id), updated_at TEXT NOT NULL,
  version INTEGER NOT NULL DEFAULT 1
);
CREATE INDEX tasks_owner ON tasks(owner_id);
CREATE INDEX tasks_project ON tasks(project_id);
CREATE INDEX users_parent ON users(parent_id);
CREATE TABLE sessions (
  token_hash TEXT PRIMARY KEY, user_id TEXT NOT NULL REFERENCES users(id), expires_at TEXT NOT NULL,
  impersonator_id TEXT REFERENCES users(id)
);
CREATE TABLE delegates (
  owner_id TEXT NOT NULL REFERENCES users(id), delegate_id TEXT NOT NULL REFERENCES users(id),
  created_at TEXT NOT NULL, PRIMARY KEY (owner_id, delegate_id)
);
CREATE TABLE delegate_requests (
  owner_id TEXT NOT NULL REFERENCES users(id), delegate_id TEXT NOT NULL REFERENCES users(id),
  created_at TEXT NOT NULL, PRIMARY KEY (owner_id, delegate_id),
  CHECK(owner_id <> delegate_id)
);
CREATE TABLE impersonation_requests (
  owner_id TEXT NOT NULL REFERENCES users(id), delegate_id TEXT NOT NULL REFERENCES users(id),
  created_at TEXT NOT NULL, PRIMARY KEY (owner_id, delegate_id),
  CHECK(owner_id <> delegate_id)
);
CREATE TABLE reporting_links (
  user_id TEXT NOT NULL REFERENCES users(id), manager_id TEXT NOT NULL REFERENCES users(id),
  created_at TEXT NOT NULL, PRIMARY KEY(user_id, manager_id), CHECK(user_id <> manager_id)
);
CREATE INDEX reporting_links_manager ON reporting_links(manager_id);
CREATE TABLE reporting_requests (
  user_id TEXT NOT NULL REFERENCES users(id), manager_id TEXT NOT NULL REFERENCES users(id),
  created_at TEXT NOT NULL, PRIMARY KEY(user_id, manager_id), CHECK(user_id <> manager_id)
);
CREATE TABLE activity (
  id TEXT PRIMARY KEY, task_id TEXT NOT NULL REFERENCES tasks(id),
  actor_id TEXT NOT NULL REFERENCES users(id), message TEXT NOT NULL, created_at TEXT NOT NULL
);
CREATE TABLE preferences (
  user_id TEXT PRIMARY KEY REFERENCES users(id), daily_time TEXT NOT NULL DEFAULT '09:00',
  push INTEGER NOT NULL DEFAULT 0, urgent INTEGER NOT NULL DEFAULT 1,
  quiet_start TEXT NOT NULL DEFAULT '20:00', quiet_end TEXT NOT NULL DEFAULT '08:00',
  muted_projects TEXT NOT NULL DEFAULT '[]', project_filter TEXT NOT NULL DEFAULT 'All',
  task_filter TEXT NOT NULL DEFAULT 'All'
);
CREATE TABLE notifications (
  id TEXT PRIMARY KEY, user_id TEXT NOT NULL REFERENCES users(id), project_id TEXT NOT NULL REFERENCES projects(id),
  kind TEXT NOT NULL, snapshot TEXT NOT NULL, scope_key TEXT NOT NULL, created_at TEXT NOT NULL,
  read_at TEXT, push_sent INTEGER NOT NULL DEFAULT 0, UNIQUE(user_id, project_id, kind, created_at)
);
CREATE TABLE devices (
  token TEXT PRIMARY KEY, user_id TEXT NOT NULL REFERENCES users(id)
);
`;

const source = new DatabaseSync(sourcePath, { readOnly: true });
const client = new pg.Client({ connectionString: destination });
let connected = false;
let sqliteTransaction = false;
let postgresTransaction = false;
try {
  source.exec("BEGIN");
  sqliteTransaction = true;
  const version = source.prepare("PRAGMA user_version").get()?.user_version;
  if (version !== 7) throw new Error(`Unsupported SQLite schema version: ${version}. Expected 7. Start the API to update the SQLite schema first.`);
  if (source.prepare("PRAGMA foreign_key_check").get()) {
    throw new Error("SQLite database contains foreign key violations; migration aborted.");
  }
  await client.connect();
  connected = true;
  await client.query("BEGIN ISOLATION LEVEL SERIALIZABLE");
  postgresTransaction = true;
  await client.query("SELECT pg_advisory_xact_lock(hashtext('orbit-sqlite-migration'))");
  const existing = await client.query<{ name: string }>(
    `SELECT c.relname AS name FROM pg_class c JOIN pg_namespace n ON n.oid=c.relnamespace
     WHERE n.nspname=current_schema() AND c.relkind IN ('r','p','v','m','f','S') LIMIT 1`,
  );
  if (existing.rows.length) {
    throw new Error("PostgreSQL target schema is not empty; migration aborted.");
  }
  await client.query(schema);
  for (const table of tables) {
    const columns = source.prepare(`PRAGMA table_info("${table}")`).all().map((column) => {
      if (typeof column.name !== "string" || !/^[a-z_]+$/.test(column.name)) {
        throw new Error(`Invalid column in SQLite table ${table}.`);
      }
      return column.name;
    });
    if (!columns.length) throw new Error(`SQLite table ${table} is missing.`);
    const targetColumns = await client.query<{ column_name: string }>(
      `SELECT column_name FROM information_schema.columns
       WHERE table_schema=current_schema() AND table_name=$1`,
      [table],
    );
    const expectedColumns = targetColumns.rows.map((row) => row.column_name).sort();
    if (JSON.stringify([...columns].sort()) !== JSON.stringify(expectedColumns)) {
      throw new Error(`SQLite table ${table} does not match the expected schema.`);
    }
    const names = columns.map((column) => `"${column}"`).join(",");
    const placeholders = columns.map((_, index) => `$${index + 1}`).join(",");
    const rows = source.prepare(`SELECT ${names} FROM "${table}"`).all();
    for (const row of rows) {
      await client.query(
        `INSERT INTO "${table}" (${names}) VALUES (${placeholders})`,
        columns.map((column) => row[column]),
      );
    }
    const count = await client.query<{ count: string }>(`SELECT COUNT(*) AS count FROM "${table}"`);
    if (Number(count.rows[0]?.count) !== rows.length) {
      throw new Error(`Row count mismatch for ${table}.`);
    }
    console.log(`${table}: ${rows.length} rows copied`);
  }
  await client.query("COMMIT");
  postgresTransaction = false;
  source.exec("COMMIT");
  sqliteTransaction = false;
  console.log("SQLite snapshot copied to PostgreSQL. The Orbit API still uses SQLite.");
} catch (error) {
  if (postgresTransaction) await client.query("ROLLBACK");
  if (sqliteTransaction) source.exec("ROLLBACK");
  throw error;
} finally {
  if (connected) await client.end();
  source.close();
}
