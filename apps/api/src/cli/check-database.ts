import { existsSync } from "node:fs";
import { openRuntimeDatabase } from "../models/runtime-database.ts";

if (existsSync(".env")) process.loadEnvFile(".env");
const db = await openRuntimeDatabase(undefined, { seed: false });
try {
  await db.runInContext(async () => { await db.prepare("SELECT 1").get(); });
  console.log("PostgreSQL connection and schema are ready.");
} finally {
  await db.close();
}
