import { randomBytes } from "node:crypto";
import { existsSync } from "node:fs";
import { hashPassword, openDatabase, seedDatabase } from "./database.ts";

if (existsSync(".env")) process.loadEnvFile(".env");
if (process.env.SEED_DEMO && process.env.SEED_DEMO !== "true")
  throw new Error("Demo setup is disabled by SEED_DEMO. Do not run this against a real workspace.");
const db = openDatabase(process.env.DATABASE_PATH ?? "orbit.db");
const password = () => `Orbit-${randomBytes(12).toString("base64url")}!`;
try {
  const nonDemo = db
    .prepare("SELECT id FROM users WHERE email NOT LIKE '%@orbit.demo' LIMIT 1")
    .get();
  if (nonDemo)
    throw new Error("This database has non-demo accounts. Refusing to modify credentials.");
  seedDatabase(db, password());
  const personas = [
    { id: "ceo", username: "folk.head", persona: "Sam", email: "ceo@orbit.demo" },
    { id: "alex", username: "folk.guide", persona: "Alex", email: "alex@orbit.demo" },
    { id: "leo", username: "folk.member", persona: "Leo", email: "leo@orbit.demo" },
  ].map((p) => ({ ...p, password: password() }));
  db.exec("BEGIN");
  try {
    for (const p of personas) {
      const result = db
        .prepare("UPDATE users SET username=?,password_hash=? WHERE id=? AND email=?")
        .run(p.username, hashPassword(p.password), p.id, p.email);
      if (result.changes !== 1)
        throw new Error(`The demo ${p.persona} account is missing; no credentials were changed.`);
      db.prepare("DELETE FROM sessions WHERE user_id=?").run(p.id);
      db.prepare("DELETE FROM devices WHERE user_id=?").run(p.id);
    }
    db.exec("COMMIT");
  } catch (error) {
    db.exec("ROLLBACK");
    throw error;
  }
  console.log("Local demo credentials (running this command again rotates these three passwords):");
  console.table(
    personas.map(({ persona, username, password }) => ({ persona, username, password })),
  );
} finally {
  db.close();
}
