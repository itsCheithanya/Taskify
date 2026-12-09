import { existsSync, writeFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { openRuntimeDatabase } from "../models/runtime-database.ts";
import type { Person, Phase } from "../models/entities.ts";

// Produces a human-readable JSON snapshot of the current demo organization, for manually
// testing the sample accounts. This file documents data that
// already lives in PostgreSQL; the app never reads this JSON at runtime.
if (existsSync(".env")) process.loadEnvFile(".env");
const db = await openRuntimeDatabase(undefined, { seed: false });
try {
  await db.runInContext(async () => {
  const people = (await db
    .prepare("SELECT id,name,email,username,role,title,team,parent_id FROM users ORDER BY id")
    .all()) as unknown as Person[];
  const projects = (await db
    .prepare("SELECT id,name,owner_id,branch_id,due_date,phase FROM projects ORDER BY id")
    .all()) as unknown as {
    id: string;
    name: string;
    owner_id: string;
    due_date: string;
    phase: Phase;
  }[];
  const tasks = (await db.prepare("SELECT id,project_id,owner_id,phase FROM tasks").all()) as unknown as {
    id: string;
    project_id: string;
    owner_id: string;
    phase: Phase;
  }[];
  const byId = new Map(people.map((p) => [p.id, p]));
  const persona = (id: string) => {
    const p = byId.get(id)!;
    return { id: p.id, name: p.name, username: p.username ?? null, title: p.title };
  };
  const delegates = (await db.prepare("SELECT owner_id,delegate_id FROM delegates").all()) as unknown as {
    owner_id: string;
    delegate_id: string;
  }[];
  const counts = (ownerTasks: typeof tasks) => ({
    total: ownerTasks.length,
    done: ownerTasks.filter((t) => t.phase === "Done").length,
    inProgress: ownerTasks.filter((t) => t.phase === "In progress").length,
    notStarted: ownerTasks.filter((t) => t.phase === "Not started").length,
    blocked: ownerTasks.filter((t) => t.phase === "Blocked").length,
  });
  const leads = people
    .filter((p) => projects.some((project) => project.owner_id === p.id))
    .map((lead) => ({
      ...persona(lead.id),
      projects: projects.filter((p) => p.owner_id === lead.id).map((p) => p.id),
    }));
  const output = {
    generatedAt: new Date().toISOString(),
    note: "Dummy organization and project data for testing the three Folk personas. Generated from the PostgreSQL demo database; the app itself reads live data from the database, not this file.",
    personas: {
      folkHead: persona("ceo"),
      folkGuide: persona("alex"),
      folkMember: persona("leo"),
    },
    impersonation: {
      description:
        "Anyone with accepted delegate access can open the granting person's workspace on their behalf.",
      delegates: delegates.map((d) => ({
        owner: persona(d.owner_id),
        delegate: persona(d.delegate_id),
      })),
    },
    leads,
    projects: projects.map((project) => {
      const projectTasks = tasks.filter((t) => t.project_id === project.id);
      const memberIds = [...new Set(projectTasks.map((t) => t.owner_id))].filter(
        (id) => id !== project.owner_id,
      );
      return {
        id: project.id,
        name: project.name,
        status: project.phase,
        dueDate: project.due_date,
        lead: persona(project.owner_id),
        taskCounts: counts(projectTasks),
        members: memberIds.map((id) => ({
          ...persona(id),
          taskCounts: counts(projectTasks.filter((t) => t.owner_id === id)),
        })),
      };
    }),
  };
  const target = fileURLToPath(new URL("../../test-data.json", import.meta.url));
  writeFileSync(target, JSON.stringify(output, null, 2));
  console.log(
    `Wrote ${output.projects.length} projects and ${output.leads.length} leads to ${target}`,
  );
  });
} finally {
  await db.close();
}
