import { DatabaseSync } from "node:sqlite";
import { randomBytes, scryptSync } from "node:crypto";

export type Role = "ceo" | "manager" | "employee";
export type Phase = "Done" | "In progress" | "Not started" | "Blocked";
export interface Person {
  id: string;
  name: string;
  email: string;
  role: Role;
  title: string;
  team: string;
  parent_id: string | null;
  username?: string | null;
}
export interface Task {
  id: string;
  title: string;
  project_id: string;
  owner_id: string;
  phase: Phase;
  due_date: string;
  description: string;
  blocker: string;
  completed_at: string | null;
  completed_by: string | null;
  updated_at: string;
  version: number;
}
export interface Project {
  id: string;
  name: string;
  owner_id: string;
  branch_id: string;
  due_date: string;
  phase: Exclude<Phase, "Blocked">;
}

export function hashPassword(password: string, salt = randomBytes(16).toString("hex")) {
  return `${salt}:${scryptSync(password, salt, 64).toString("hex")}`;
}

export function openDatabase(path: string) {
  const db = new DatabaseSync(path);
  const previousVersion = Number(db.prepare("PRAGMA user_version").get()?.user_version ?? 0);
  if (previousVersion > 7) {
    db.close();
    throw new Error(`Unsupported SQLite schema version: ${previousVersion}. Maximum supported version is 7.`);
  }
  db.exec(`
    PRAGMA foreign_keys = ON;
    PRAGMA journal_mode = WAL;
    PRAGMA busy_timeout = 5000;
    CREATE TABLE IF NOT EXISTS users (
      id TEXT PRIMARY KEY, name TEXT NOT NULL, email TEXT UNIQUE NOT NULL,
      password_hash TEXT NOT NULL, role TEXT NOT NULL CHECK(role IN ('ceo','manager','employee')),
      title TEXT NOT NULL, team TEXT NOT NULL, parent_id TEXT REFERENCES users(id)
    );
    CREATE TABLE IF NOT EXISTS projects (
      id TEXT PRIMARY KEY, name TEXT NOT NULL, owner_id TEXT NOT NULL REFERENCES users(id),
      branch_id TEXT NOT NULL REFERENCES users(id), due_date TEXT NOT NULL,
      phase TEXT NOT NULL DEFAULT 'Not started' CHECK(phase IN ('Done','In progress','Not started'))
    );
    CREATE TABLE IF NOT EXISTS tasks (
      id TEXT PRIMARY KEY, title TEXT NOT NULL, project_id TEXT NOT NULL REFERENCES projects(id),
      owner_id TEXT NOT NULL REFERENCES users(id),
      phase TEXT NOT NULL CHECK(phase IN ('Done','In progress','Not started','Blocked')),
      due_date TEXT NOT NULL, description TEXT NOT NULL DEFAULT '', blocker TEXT NOT NULL DEFAULT '',
      completed_at TEXT, completed_by TEXT REFERENCES users(id), updated_at TEXT NOT NULL,
      version INTEGER NOT NULL DEFAULT 1
    );
    CREATE INDEX IF NOT EXISTS tasks_owner ON tasks(owner_id);
    CREATE INDEX IF NOT EXISTS tasks_project ON tasks(project_id);
    CREATE INDEX IF NOT EXISTS users_parent ON users(parent_id);
    CREATE TABLE IF NOT EXISTS sessions (
      token_hash TEXT PRIMARY KEY, user_id TEXT NOT NULL REFERENCES users(id), expires_at TEXT NOT NULL,
      impersonator_id TEXT REFERENCES users(id)
    );
    CREATE TABLE IF NOT EXISTS delegates (
      owner_id TEXT NOT NULL REFERENCES users(id), delegate_id TEXT NOT NULL REFERENCES users(id),
      created_at TEXT NOT NULL, PRIMARY KEY (owner_id, delegate_id)
    );
    CREATE TABLE IF NOT EXISTS delegate_requests (
      owner_id TEXT NOT NULL REFERENCES users(id), delegate_id TEXT NOT NULL REFERENCES users(id),
      created_at TEXT NOT NULL, PRIMARY KEY (owner_id, delegate_id),
      CHECK(owner_id <> delegate_id)
    );
    CREATE TABLE IF NOT EXISTS impersonation_requests (
      owner_id TEXT NOT NULL REFERENCES users(id), delegate_id TEXT NOT NULL REFERENCES users(id),
      created_at TEXT NOT NULL, PRIMARY KEY (owner_id, delegate_id),
      CHECK(owner_id <> delegate_id)
    );
    CREATE TABLE IF NOT EXISTS reporting_links (
      user_id TEXT NOT NULL REFERENCES users(id), manager_id TEXT NOT NULL REFERENCES users(id),
      created_at TEXT NOT NULL, PRIMARY KEY(user_id, manager_id), CHECK(user_id <> manager_id)
    );
    CREATE INDEX IF NOT EXISTS reporting_links_manager ON reporting_links(manager_id);
    CREATE TABLE IF NOT EXISTS reporting_requests (
      user_id TEXT NOT NULL REFERENCES users(id), manager_id TEXT NOT NULL REFERENCES users(id),
      created_at TEXT NOT NULL, PRIMARY KEY(user_id, manager_id), CHECK(user_id <> manager_id)
    );
    CREATE TABLE IF NOT EXISTS activity (
      id TEXT PRIMARY KEY, task_id TEXT NOT NULL REFERENCES tasks(id),
      actor_id TEXT NOT NULL REFERENCES users(id), message TEXT NOT NULL, created_at TEXT NOT NULL
    );
    CREATE TABLE IF NOT EXISTS preferences (
      user_id TEXT PRIMARY KEY REFERENCES users(id), daily_time TEXT NOT NULL DEFAULT '09:00',
      push INTEGER NOT NULL DEFAULT 0, urgent INTEGER NOT NULL DEFAULT 1,
      quiet_start TEXT NOT NULL DEFAULT '20:00', quiet_end TEXT NOT NULL DEFAULT '08:00',
      muted_projects TEXT NOT NULL DEFAULT '[]', project_filter TEXT NOT NULL DEFAULT 'All',
      task_filter TEXT NOT NULL DEFAULT 'All'
    );
    CREATE TABLE IF NOT EXISTS notifications (
      id TEXT PRIMARY KEY, user_id TEXT NOT NULL REFERENCES users(id), project_id TEXT NOT NULL REFERENCES projects(id),
      kind TEXT NOT NULL, snapshot TEXT NOT NULL, scope_key TEXT NOT NULL, created_at TEXT NOT NULL,
      read_at TEXT, push_sent INTEGER NOT NULL DEFAULT 0, UNIQUE(user_id, project_id, kind, created_at)
    );
    CREATE TABLE IF NOT EXISTS devices (
      token TEXT PRIMARY KEY, user_id TEXT NOT NULL REFERENCES users(id)
    );
  `);
  if (
    !db
      .prepare("PRAGMA table_info(projects)")
      .all()
      .some((column) => column.name === "phase")
  ) {
    db.exec(
      "ALTER TABLE projects ADD COLUMN phase TEXT NOT NULL DEFAULT 'Not started' CHECK(phase IN ('Done','In progress','Not started'))",
    );
  }
  if (
    !db
      .prepare("PRAGMA table_info(users)")
      .all()
      .some((column) => column.name === "username")
  ) {
    db.exec("ALTER TABLE users ADD COLUMN username TEXT");
  }
  if (
    !db
      .prepare("PRAGMA table_info(sessions)")
      .all()
      .some((column) => column.name === "impersonator_id")
  ) {
    db.exec("ALTER TABLE sessions ADD COLUMN impersonator_id TEXT REFERENCES users(id)");
  }
  if (previousVersion > 0 && previousVersion < 5) {
    db.exec(`
      BEGIN IMMEDIATE;
      INSERT OR IGNORE INTO delegate_requests(owner_id,delegate_id,created_at)
        SELECT owner_id,delegate_id,created_at FROM delegates WHERE owner_id <> delegate_id;
      DELETE FROM delegates;
      DELETE FROM sessions WHERE impersonator_id IS NOT NULL;
      PRAGMA user_version = 5;
      COMMIT;
    `);
  }
  db.exec(
    "CREATE UNIQUE INDEX IF NOT EXISTS users_username ON users(username); PRAGMA user_version = 7",
  );
  return db;
}
export type Database = ReturnType<typeof openDatabase>;

export function seedDatabase(db: Database, password: string) {
  if ((db.prepare("SELECT COUNT(*) AS n FROM users").get()?.n as number) > 0) return;
  if (password.length < 12) throw new Error("DEMO_PASSWORD must contain at least 12 characters.");
  const users: Person[] = [
    {
      id: "ceo",
      name: "Sam Morgan",
      email: "ceo@orbit.demo",
      role: "ceo",
      title: "Chief executive officer",
      team: "Northstar",
      parent_id: null,
    },
    {
      id: "maya",
      name: "Maya Chen",
      email: "maya@orbit.demo",
      role: "manager",
      title: "Product director",
      team: "Product & delivery",
      parent_id: "ceo",
    },
    {
      id: "alex",
      name: "Alex Rivera",
      email: "alex@orbit.demo",
      role: "manager",
      title: "Engineering lead",
      team: "Engineering",
      parent_id: "maya",
    },
    {
      id: "leo",
      name: "Leo Martin",
      email: "leo@orbit.demo",
      role: "employee",
      title: "Backend engineer",
      team: "Engineering",
      parent_id: "alex",
    },
    {
      id: "nina",
      name: "Nina Patel",
      email: "nina@orbit.demo",
      role: "employee",
      title: "Frontend engineer",
      team: "Engineering",
      parent_id: "alex",
    },
    {
      id: "priya",
      name: "Priya Shah",
      email: "priya@orbit.demo",
      role: "manager",
      title: "Design lead",
      team: "Design",
      parent_id: "maya",
    },
    {
      id: "ava",
      name: "Ava Brooks",
      email: "ava@orbit.demo",
      role: "employee",
      title: "Product designer",
      team: "Design",
      parent_id: "priya",
    },
    {
      id: "jordan",
      name: "Jordan Lee",
      email: "jordan@orbit.demo",
      role: "manager",
      title: "Platform director",
      team: "Platform",
      parent_id: "ceo",
    },
    {
      id: "eli",
      name: "Eli Park",
      email: "eli@orbit.demo",
      role: "employee",
      title: "Platform engineer",
      team: "Platform",
      parent_id: "jordan",
    },
    {
      id: "robin",
      name: "Robin Ellis",
      email: "robin@orbit.demo",
      role: "manager",
      title: "Operations director",
      team: "Operations",
      parent_id: "ceo",
    },
    {
      id: "kai",
      name: "Kai Reed",
      email: "kai@orbit.demo",
      role: "employee",
      title: "Operations specialist",
      team: "Operations",
      parent_id: "robin",
    },
  ];
  db.exec("BEGIN");
  try {
    const userInsert = db.prepare(
      "INSERT INTO users(id,name,email,password_hash,role,title,team,parent_id,username) VALUES (?,?,?,?,?,?,?,?,?)",
    );
    const hashed = hashPassword(password);
    for (const u of users) {
      const username =
        u.id === "ceo"
          ? "folk.head"
          : u.id === "alex"
            ? "folk.guide"
            : u.id === "leo"
              ? "folk.member"
              : null;
      userInsert.run(u.id, u.name, u.email, hashed, u.role, u.title, u.team, u.parent_id, username);
      db.prepare("INSERT INTO preferences(user_id) VALUES (?)").run(u.id);
    }
    const projects = [
      ["orion", "Orion launch", "maya", "maya", "2026-11-26"],
      ["portal", "Customer portal", "maya", "maya", "2026-11-28"],
      ["data", "Data platform", "jordan", "jordan", "2026-12-12"],
      ["brand", "Brand refresh", "priya", "maya", "2026-12-16"],
      ["mobile", "Mobile experience", "alex", "maya", "2026-12-22"],
      ["support", "Support playbook", "robin", "robin", "2026-12-20"],
      ["insights", "Customer insights", "jordan", "jordan", "2026-12-18"],
      ["onboarding", "New hire onboarding", "robin", "robin", "2026-12-15"],
      ["security", "Access review", "jordan", "jordan", "2026-11-20"],
      ["docs", "Team handbook", "robin", "robin", "2026-11-22"],
      ["research", "Discovery sprint", "priya", "maya", "2026-11-24"],
      ["planning", "Quarterly planning", "robin", "robin", "2026-11-25"],
    ];
    for (const [index, p] of projects.entries()) {
      db.prepare("INSERT INTO projects VALUES (?,?,?,?,?,?)").run(
        ...p,
        index >= 8 ? "Done" : index === 3 ? "Not started" : "In progress",
      );
    }
    let serial = 0;
    const now = new Date().toISOString();
    const insert = db.prepare(`INSERT INTO tasks
      (id,title,project_id,owner_id,phase,due_date,description,blocker,completed_at,completed_by,updated_at)
      VALUES (?,?,?,?,?,?,?,?,?,?,?)`);
    const group = (project: string, owners: string[], counts: number[], overdue: number) => {
      const phases: Phase[] = ["Done", "In progress", "Not started", "Blocked"];
      let unfinished = 0;
      phases.forEach((phase, pi) => {
        for (let i = 0; i < (counts[pi] ?? 0); i++) {
          serial++;
          const apiReview = project === "orion" && owners[0] === "leo" && phase === "Blocked";
          const late =
            phase !== "Done" &&
            (apiReview ||
              unfinished < overdue - (project === "orion" && owners[0] === "leo" ? 1 : 0));
          if (phase !== "Done") unfinished++;
          const owner =
            project === "orion" && owners[0] === "leo"
              ? apiReview || (i === 0 && (phase === "Done" || phase === "In progress"))
                ? "leo"
                : i % 2
                  ? "nina"
                  : "alex"
              : owners[i % owners.length]!;
          const title = apiReview
            ? "API contract review"
            : project === "orion" && phase === "In progress" && i === 1
              ? "Checkout UI"
              : `${["Delivery checklist", "Integration review", "Quality validation", "Release preparation", "Stakeholder review"][i % 5]} ${i + 1}`;
          insert.run(
            apiReview ? "OR-024" : `TASK-${String(serial).padStart(3, "0")}`,
            title,
            project,
            owner,
            phase,
            late ? "2026-11-28" : "2027-01-15",
            apiReview
              ? "Review the checkout API contract and confirm the error response format."
              : `Coordinate ${title.toLowerCase()} and share the outcome with your reporting manager.`,
            phase === "Blocked" ? "Waiting for the schema decision." : "",
            phase === "Done" ? now : null,
            phase === "Done" ? owner : null,
            now,
          );
        }
      });
    };
    group(
      "orion",
      ["leo", "nina", "alex", "nina", "nina", "alex", "nina", "alex"],
      [15, 6, 2, 1],
      3,
    );
    group("orion", ["ava", "priya"], [9, 4, 2, 1], 1);
    group("portal", ["leo", "nina", "ava", "alex", "priya"], [16, 8, 2, 2], 5);
    group("data", ["eli", "jordan"], [8, 8, 2, 2], 0);
    group("brand", ["ava"], [0, 0, 4, 0], 0);
    group("mobile", ["nina", "alex"], [3, 2, 0, 0], 0);
    group("support", ["kai"], [3, 2, 0, 0], 0);
    group("insights", ["eli"], [3, 1, 0, 0], 0);
    group("onboarding", ["kai"], [3, 1, 0, 0], 0);
    group("security", ["eli"], [5, 0, 0, 0], 0);
    group("docs", ["kai"], [5, 0, 0, 0], 0);
    group("research", ["ava"], [4, 0, 0, 0], 0);
    group("planning", ["kai"], [4, 0, 0, 0], 0);
    db.prepare("INSERT INTO activity VALUES (?,?,?,?,?)").run(
      "seed-blocker",
      "OR-024",
      "leo",
      "Flagged a blocker: Waiting for the schema decision.",
      now,
    );
    db.exec("COMMIT");
  } catch (error) {
    db.exec("ROLLBACK");
    throw error;
  }
}
