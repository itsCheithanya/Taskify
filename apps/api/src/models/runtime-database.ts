import { AsyncLocalStorage } from "node:async_hooks";
import pg from "pg";
import { seedDatabase } from "./demo-data.ts";
import { postgresPhoneSchema, postgresSchema, postgresTables, postgresTeamsSchema, schemaVersion } from "./postgres-schema.ts";

type Value = string | number | bigint | Uint8Array | null;
type Row = Record<string, unknown>;
export interface RuntimeStore {
  prepare(sql: string): {
    get(...values: Value[]): Promise<Row | undefined>;
    all(...values: Value[]): Promise<Row[]>;
    run(...values: Value[]): Promise<{ changes: number }>;
  };
  exec(sql: string): Promise<void>;
  runInContext<T>(callback: () => Promise<T>): Promise<T>;
  runExclusive(name: string, callback: () => Promise<void>): Promise<boolean>;
  close(): Promise<void>;
}

function placeholders(sql: string) {
  let index = 0;
  return sql.replace(/\?/g, () => `$${++index}`);
}

async function initializePostgres(client: pg.PoolClient) {
  await client.query("BEGIN");
  try {
    await client.query("SELECT pg_advisory_xact_lock(hashtext('orbit-schema-v7'))");
    const objects = await client.query<{ name: string }>(
      `SELECT c.relname AS name FROM pg_class c JOIN pg_namespace n ON n.oid=c.relnamespace
       WHERE n.nspname=current_schema() AND c.relkind IN ('r','p','v','m','f','S')`,
    );
    let from = 7;
    if (!objects.rows.length) {
      await client.query(postgresSchema);
    } else if (objects.rows.some((row) => row.name === "orbit_schema_version")) {
      const version = await client.query<{ version: number }>("SELECT version FROM orbit_schema_version");
      const current = version.rows.length === 1 ? version.rows[0]?.version : undefined;
      if (current === schemaVersion) {
        await client.query("COMMIT");
        return;
      }
      if (current !== 7 && current !== 8)
        throw new Error(`Unsupported PostgreSQL schema version; expected version 7, 8 or ${schemaVersion}.`);
      from = current;
      await client.query("DROP TABLE orbit_schema_version");
    } else {
      // Migration imports exactly these tables; reject partial or foreign schemas.
      const actual = objects.rows.map((row) => row.name).sort();
      if (JSON.stringify(actual) !== JSON.stringify([...postgresTables].sort()))
        throw new Error("Unknown PostgreSQL schema; expected a complete Orbit v7 migration.");
      const describe = async () => {
        const columns = await client.query(
          `SELECT table_name,column_name,data_type,is_nullable,column_default FROM information_schema.columns
           WHERE table_schema=current_schema() ORDER BY table_name,ordinal_position`,
        );
        const constraints = await client.query(
          `SELECT t.relname AS table_name,c.contype,pg_get_constraintdef(c.oid, true) AS definition
           FROM pg_constraint c JOIN pg_class t ON t.oid=c.conrelid
           JOIN pg_namespace n ON n.oid=t.relnamespace WHERE n.nspname=current_schema()
           ORDER BY t.relname,c.contype,definition`,
        );
        return { columns: columns.rows, constraints: constraints.rows };
      };
      const actualShape = await describe();
      // Compare against temporary tables without requiring CREATE SCHEMA privileges.
      const searchPath = (await client.query<{ search_path: string }>("SHOW search_path")).rows[0]!.search_path;
      await client.query("SET LOCAL search_path TO pg_temp");
      await client.query(postgresSchema.replaceAll("CREATE TABLE ", "CREATE TEMP TABLE "));
      const expectedShape = await describe();
      await client.query("SELECT set_config('search_path', $1, true)", [searchPath]);
      await client.query(`DROP TABLE ${postgresTables.map((table) => `pg_temp."${table}"`).join(",")} CASCADE`);
      if (JSON.stringify(actualShape) !== JSON.stringify(expectedShape))
        throw new Error("Unknown PostgreSQL schema; migrated tables do not match Orbit v7.");
    }
    if (from < 8) await client.query(postgresTeamsSchema);
    await client.query(postgresPhoneSchema);
    await client.query(
      `CREATE TABLE orbit_schema_version (version INTEGER PRIMARY KEY CHECK (version = ${schemaVersion}))`,
    );
    await client.query(`INSERT INTO orbit_schema_version VALUES (${schemaVersion})`);
    await client.query("COMMIT");
  } catch (error) {
    await client.query("ROLLBACK");
    throw error;
  }
}

export async function openRuntimeDatabase(
  connectionString = process.env.DATABASE_URL,
  options: { seed?: boolean } = {},
): Promise<RuntimeStore> {
  if (!connectionString) throw new Error("DATABASE_URL is required for PostgreSQL.");
  if (process.env.VERCEL && process.env.SEED_DEMO === "true")
    throw new Error("Vercel does not permit SEED_DEMO.");
  const pool = new pg.Pool({
    connectionString,
    max: 5,
    connectionTimeoutMillis: 15_000,
    idleTimeoutMillis: 10_000,
    allowExitOnIdle: true,
  });
  try {
    const client = await pool.connect();
    try { await initializePostgres(client); } finally { client.release(); }
  } catch (error) {
    await pool.end();
    throw error;
  }
  const context = new AsyncLocalStorage<{ client: pg.PoolClient; active: boolean; pending: Set<Promise<unknown>> }>();
  const current = () => {
    const state = context.getStore();
    if (!state?.active) throw new Error("Database access requires an active store.runInContext().");
    return state;
  };
  const query = <T extends pg.QueryResultRow = Row>(text: string, values?: Value[]) => {
    const state = current();
    const pending = state.client.query<T>(text, values);
    state.pending.add(pending);
    void pending.then(() => state.pending.delete(pending), () => state.pending.delete(pending));
    return pending;
  };
  const store: RuntimeStore = {
    prepare(sql) {
      const text = placeholders(sql);
      return {
        async get(...values) { return (await query(text, values)).rows[0]; },
        async all(...values) { return (await query(text, values)).rows; },
        async run(...values) { return { changes: (await query(text, values)).rowCount ?? 0 }; },
      };
    },
    async exec(sql) {
      const begin = /^BEGIN(?: IMMEDIATE)?$/i.test(sql.trim());
      await query(begin ? "BEGIN" : sql);
      if (begin) await query("SELECT pg_advisory_xact_lock(hashtext('orbit-write-transaction'))");
    },
    async runInContext(callback) {
      if (context.getStore()?.active) return callback();
      const client = await pool.connect();
      const state = { client, active: true, pending: new Set<Promise<unknown>>() };
      try { return await context.run(state, callback); }
      finally {
        state.active = false;
        await Promise.allSettled([...state.pending]);
        try { await client.query("ROLLBACK"); client.release(); }
        catch { client.release(true); }
      }
    },
    async runExclusive(name, callback) {
      return store.runInContext(async () => {
        const result = await query<{ locked: boolean }>(
          "SELECT pg_try_advisory_lock(hashtext($1)) AS locked", [`orbit-job:${name}`],
        );
        if (!result.rows[0]?.locked) return false;
        try { await callback(); return true; }
        finally { await query("SELECT pg_advisory_unlock(hashtext($1))", [`orbit-job:${name}`]); }
      });
    },
    async close() { await pool.end(); },
  };
  if (options.seed !== false && process.env.SEED_DEMO === "true") {
    try { await store.runInContext(() => seedDatabase(store, process.env.DEMO_PASSWORD ?? "")); }
    catch (error) { await store.close(); throw error; }
  }
  return store;
}
