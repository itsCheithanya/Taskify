import type { RuntimeStore } from "./runtime-database.ts";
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

export async function seedDatabase(db: RuntimeStore, password: string) {
  await db.exec("BEGIN");
  try {
  if (Number((await db.prepare("SELECT COUNT(*) AS n FROM users").get())?.n) > 0) { await db.exec("COMMIT"); return; }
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
      (await userInsert.run(u.id, u.name, u.email, hashed, u.role, u.title, u.team, u.parent_id, username));
      (await db.prepare("INSERT INTO preferences(user_id) VALUES (?)").run(u.id));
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
      (await db.prepare("INSERT INTO projects VALUES (?,?,?,?,?,?)").run(
        ...p,
        index >= 8 ? "Done" : index === 3 ? "Not started" : "In progress",
      ));
    }
    let serial = 0;
    const now = new Date().toISOString();
    const insert = db.prepare(`INSERT INTO tasks
      (id,title,project_id,owner_id,phase,due_date,description,blocker,completed_at,completed_by,updated_at)
      VALUES (?,?,?,?,?,?,?,?,?,?,?)`);
    const group = async (project: string, owners: string[], counts: number[], overdue: number) => {
      const phases: Phase[] = ["Done", "In progress", "Not started", "Blocked"];
      let unfinished = 0;
      for (const [pi, phase] of phases.entries()) {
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
          (await insert.run(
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
          ));
        }
      }
    };
    await group(
      "orion",
      ["leo", "nina", "alex", "nina", "nina", "alex", "nina", "alex"],
      [15, 6, 2, 1],
      3,
    );
    await group("orion", ["ava", "priya"], [9, 4, 2, 1], 1);
    await group("portal", ["leo", "nina", "ava", "alex", "priya"], [16, 8, 2, 2], 5);
    await group("data", ["eli", "jordan"], [8, 8, 2, 2], 0);
    await group("brand", ["ava"], [0, 0, 4, 0], 0);
    await group("mobile", ["nina", "alex"], [3, 2, 0, 0], 0);
    await group("support", ["kai"], [3, 2, 0, 0], 0);
    await group("insights", ["eli"], [3, 1, 0, 0], 0);
    await group("onboarding", ["kai"], [3, 1, 0, 0], 0);
    await group("security", ["eli"], [5, 0, 0, 0], 0);
    await group("docs", ["kai"], [5, 0, 0, 0], 0);
    await group("research", ["ava"], [4, 0, 0, 0], 0);
    await group("planning", ["kai"], [4, 0, 0, 0], 0);
    (await db.prepare("INSERT INTO activity VALUES (?,?,?,?,?)").run(
      "seed-blocker",
      "OR-024",
      "leo",
      "Flagged a blocker: Waiting for the schema decision.",
      now,
    ));
    (await db.exec("COMMIT"));
  } catch (error) {
    (await db.exec("ROLLBACK"));
    throw error;
  }
}
