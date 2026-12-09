import { ForbiddenException, Inject, Injectable } from "@nestjs/common";
import { randomUUID } from "node:crypto";
import type { RequestBody } from "../models/request-schemas.ts";
import type { Person } from "../models/entities.ts";
import type { RuntimeStore } from "../models/runtime-database.ts";
import { DATABASE, WorkspaceContext } from "./workspace-context.ts";
import { unavailable } from "./errors.ts";

@Injectable()
export class ProjectsService {
  constructor(
    @Inject(DATABASE) private readonly db: RuntimeStore,
    private readonly context: WorkspaceContext,
  ) {}

  async createProject(user: Person, body: RequestBody<"createProject">) {
    const { people } = (await this.context.forUser(user));
    const input = body;
    const owner = people.find((p) => p.id === input.owner_id);
    if (!owner) throw unavailable();
    const id = randomUUID();
    (await this.db
      .prepare("INSERT INTO projects(id,name,owner_id,branch_id,due_date) VALUES (?,?,?,?,?)")
      .run(id, input.name, owner.id, owner.id, input.due_date));
    return { id };
  }

  async updateProject(user: Person, id: string, body: RequestBody<"updateProject">) {
    const { people, projects } = await this.context.forUser(user);
    const project = projects.find((p) => p.id === id);
    if (!project || !people.some((p) => p.id === project.owner_id)) throw unavailable();
    const input = body;
    if (input.phase !== undefined && project.owner_id !== user.id) throw unavailable();
    (await this.db
      .prepare("UPDATE projects SET name=COALESCE(?,name), due_date=COALESCE(?,due_date), phase=COALESCE(?,phase) WHERE id=?")
      .run(input.name ?? null, input.due_date ?? null, input.phase ?? null, id));
    return { ok: true };
  }

  async deleteProject(user: Person, id: string) {
    const { people, tasks, projects } = await this.context.forUser(user);
    const project = projects.find((p) => p.id === id);
    if (!project || !people.some((p) => p.id === project.owner_id)) throw unavailable();
    const all = await this.db.prepare("SELECT id FROM tasks WHERE project_id=?").all(id);
    // Refuse to remove work the caller cannot see.
    if (all.some((row) => !tasks.some((t) => t.id === row.id)))
      throw new ForbiddenException(
        "This project has tasks outside your reporting scope, so it cannot be deleted.",
      );
    (await this.db.exec("BEGIN"));
    try {
      (await this.db
        .prepare("DELETE FROM activity WHERE task_id IN (SELECT id FROM tasks WHERE project_id=?)")
        .run(id));
      (await this.db.prepare("DELETE FROM tasks WHERE project_id=?").run(id));
      (await this.db.prepare("DELETE FROM notifications WHERE project_id=?").run(id));
      (await this.db.prepare("DELETE FROM projects WHERE id=?").run(id));
      (await this.db.exec("COMMIT"));
    } catch (error) {
      (await this.db.exec("ROLLBACK"));
      throw error;
    }
    return { ok: true };
  }
}
