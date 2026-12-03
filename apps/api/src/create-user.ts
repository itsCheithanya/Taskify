import { existsSync } from "node:fs";
import { parseArgs } from "node:util";
import { randomUUID } from "node:crypto";
import { z } from "zod";
import { hashPassword, openDatabase } from "./database.ts";

if (existsSync(".env")) process.loadEnvFile(".env");
const { values } = parseArgs({
  options: {
    name: { type: "string" },
    email: { type: "string" },
    role: { type: "string" },
    title: { type: "string" },
    team: { type: "string" },
    manager: { type: "string" },
  },
});
const input = z
  .object({
    name: z.string().trim().min(2),
    email: z.email().transform((v) => v.toLowerCase()),
    role: z.enum(["ceo", "manager", "employee"]).default("employee"),
    title: z.string().trim().min(2),
    team: z.string().trim().min(2),
    manager: z.email().optional(),
    password: z.string().min(12).max(256),
  })
  .parse({ ...values, password: process.env.ORBIT_NEW_USER_PASSWORD });
const db = openDatabase(process.env.DATABASE_PATH ?? "orbit.db");
try {
  const manager = input.manager
    ? db.prepare("SELECT id,role FROM users WHERE email=?").get(input.manager.toLowerCase())
    : undefined;
  if (input.manager && !manager) throw new Error("Provide an existing reporting parent email.");
  const id = randomUUID();
  db.exec("BEGIN");
  try {
    db.prepare(
      "INSERT INTO users(id,name,email,password_hash,role,title,team,parent_id) VALUES (?,?,?,?,?,?,?,?)",
    ).run(
      id,
      input.name,
      input.email,
      hashPassword(input.password),
      input.role,
      input.title,
      input.team,
      manager ? String(manager.id) : null,
    );
    db.prepare("INSERT INTO preferences(user_id) VALUES (?)").run(id);
    db.exec("COMMIT");
  } catch (error) {
    db.exec("ROLLBACK");
    throw error;
  }
  console.log(`Created account ${input.email}.`);
} finally {
  db.close();
}
