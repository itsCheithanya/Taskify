import type { Database, Person, Phase, Project, Task } from "./database.ts";

export const phases: Phase[] = ["Done", "In progress", "Not started", "Blocked"];
export const publicPersonColumns = "id,name,email,role,title,team,parent_id,username";
export type ScopedPerson = Person & { parent_ids: string[] };

export function scopePeople(db: Database, userId: string): ScopedPerson[] {
  const people = db
    .prepare(`
    WITH RECURSIVE edges(child, parent) AS (
      SELECT id,parent_id FROM users WHERE parent_id IS NOT NULL
      UNION SELECT user_id,manager_id FROM reporting_links
    ), branch(id) AS (
      SELECT id FROM users WHERE id=?
      UNION SELECT e.child FROM edges e JOIN branch b ON e.parent=b.id
    ) SELECT ${publicPersonColumns} FROM users WHERE id IN (SELECT id FROM branch)
  `)
    .all(userId) as unknown as Person[];
  const ids = new Set(people.map((p) => p.id));
  const links = db.prepare("SELECT user_id, manager_id FROM reporting_links").all();
  return people.map((p) => ({
    ...p,
    parent_ids: [...new Set([
      ...(p.parent_id && ids.has(p.parent_id) ? [p.parent_id] : []),
      ...links.filter((link) => link.user_id === p.id && ids.has(String(link.manager_id)))
        .map((link) => String(link.manager_id)),
    ])],
  }));
}

export function scopedTasks(db: Database, userId: string): Task[] {
  return db
    .prepare(`
    WITH RECURSIVE edges(child, parent) AS (
      SELECT id,parent_id FROM users WHERE parent_id IS NOT NULL
      UNION SELECT user_id,manager_id FROM reporting_links
    ), branch(id) AS (
      SELECT id FROM users WHERE id=?
      UNION SELECT e.child FROM edges e JOIN branch b ON e.parent=b.id
    ) SELECT * FROM tasks WHERE owner_id IN (SELECT id FROM branch) ORDER BY due_date,title
  `)
    .all(userId) as unknown as Task[];
}

export function today(timezone: string, now = new Date()) {
  return new Intl.DateTimeFormat("en-CA", {
    timeZone: timezone,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(now);
}
export function summarize(tasks: Task[], date: string) {
  return {
    total: tasks.length,
    done: tasks.filter((t) => t.phase === "Done").length,
    inProgress: tasks.filter((t) => t.phase === "In progress").length,
    notStarted: tasks.filter((t) => t.phase === "Not started").length,
    blocked: tasks.filter((t) => t.phase === "Blocked").length,
    overdue: tasks.filter((t) => t.phase !== "Done" && t.due_date < date).length,
  };
}
export function projectPhase(tasks: Task[]): Exclude<Phase, "Blocked"> {
  if (tasks.length && tasks.every((t) => t.phase === "Done")) return "Done";
  if (tasks.length && tasks.every((t) => t.phase === "Not started")) return "Not started";
  return tasks.length ? "In progress" : "Not started";
}
export function visibleProjects(
  db: Database,
  person: Person,
  tasks: Task[],
  people: Person[],
  date = today(process.env.ORG_TIMEZONE ?? "Asia/Kolkata"),
) {
  const ownerIds = new Set(people.map((p) => p.id));
  const projectIds = new Set(tasks.map((t) => t.project_id));
  return (db.prepare("SELECT * FROM projects").all() as unknown as Project[])
    .filter((p) => projectIds.has(p.id) || ownerIds.has(p.owner_id))
    .map((p) => {
      const own = tasks.filter((t) => t.project_id === p.id);
      const owner = db
        .prepare(`SELECT ${publicPersonColumns} FROM users WHERE id=?`)
        .get(p.owner_id) as unknown as Person;
      return {
        ...p,
        owner_name: owner.name,
        team: owner.team,
        phase: p.owner_id === person.id ? p.phase : projectPhase(own),
        summary: summarize(own, date),
        scope:
          p.owner_id === person.id ? "Your project" : "Your reporting scope",
      };
    })
    .sort((a, b) => b.summary.overdue - a.summary.overdue || a.name.localeCompare(b.name));
}
export function scopeKey(people: ScopedPerson[]) {
  return people
    .map((p) => `${p.id}:${p.parent_ids.slice().sort().join(",")}:${p.role}`)
    .sort()
    .join("|");
}
