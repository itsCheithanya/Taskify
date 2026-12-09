import { randomBytes } from "node:crypto";
import pg from "pg";
import { openRuntimeDatabase } from "../models/runtime-database.ts";

export async function createTestDatabase() {
  const connectionString = process.env.POSTGRES_TEST_URL;
  if (!connectionString) throw new Error("POSTGRES_TEST_URL is required for PostgreSQL API tests.");
  const schema = `orbit_test_${randomBytes(8).toString("hex")}`;
  const admin = new pg.Client({ connectionString });
  await admin.connect();
  await admin.query(`CREATE SCHEMA "${schema}"`);
  const url = new URL(connectionString);
  url.searchParams.set("options", `-c search_path=${schema}`);
  try {
    const db = await openRuntimeDatabase(url.toString(), { seed: false });
    return {
      db,
      url: url.toString(),
      async close() {
        try { await db.close(); }
        finally {
          try { await admin.query(`DROP SCHEMA "${schema}" CASCADE`); }
          finally { await admin.end(); }
        }
      },
    };
  } catch (error) {
    try { await admin.query(`DROP SCHEMA "${schema}" CASCADE`); }
    finally { await admin.end(); }
    throw error;
  }
}
