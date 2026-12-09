import { BadRequestException, ConflictException, Inject, Injectable } from "@nestjs/common";
import { randomUUID } from "node:crypto";
import type { RequestBody } from "../models/request-schemas.ts";
import type { Person } from "../models/entities.ts";
import type { RuntimeStore } from "../models/runtime-database.ts";
import { publicPersonColumns, scopePeople } from "../models/scope.ts";
import { refreshInbox } from "./notifications.ts";
import { DATABASE, WorkspaceContext } from "./workspace-context.ts";
import type { Session } from "./workspace-context.ts";
import { unavailable } from "./errors.ts";

@Injectable()
export class TasksService {
  constructor(
    @Inject(DATABASE) private readonly db: RuntimeStore,
    private readonly context: WorkspaceContext,
  ) {}

  async task(user: Person, id: string) {
    const { tasks, people } = (await this.context.forUser(user));
    const task = tasks.find((t) => t.id === id);
    if (!task) throw unavailable();
    const owner = people.find((p) => p.id === task.owner_id)!;
    const managers = (await this.db.prepare(
      `SELECT ${publicPersonColumns} FROM users WHERE id IN
       (SELECT parent_id FROM users WHERE id=? UNION SELECT manager_id FROM reporting_links WHERE user_id=?)`,
    ).all(owner.id, owner.id)) as unknown as Person[];
    const activity = (await this.db
      .prepare(`SELECT a.id,a.message,a.created_at,u.name AS actor_name FROM activity a
      JOIN users u ON u.id=a.actor_id WHERE a.task_id=? ORDER BY a.created_at DESC`)
      .all(task.id));
    return {
      task,
      manager: owner.parent_id ? { name: (await this.context.person(owner.parent_id)).name } : null,
      managers: managers.map((manager) => ({ name: manager.name })),
      activity,
    };
  }

  async updateTask(session: Session, id: string, body: RequestBody<"updateTask">) {
    const { user, actualUser } = session;
    const { tasks, people, projects } = (await this.context.forUser(user));
    const task = tasks.find((t) => t.id === id);
    if (!task) throw unavailable();
    const input = body;
    if (task.version !== input.version)
      throw new ConflictException(
        "This task changed. Close this sheet and reopen it to load the latest version.",
      );
    const next = {
      title: input.title ?? task.title,
      project_id: input.project_id ?? task.project_id,
      owner_id: input.owner_id ?? task.owner_id,
      due_date: input.due_date ?? task.due_date,
      description: input.description ?? task.description,
      phase: input.phase ?? task.phase,
      blocker: input.blocker ?? (input.phase && input.phase !== task.phase ? "" : task.blocker),
    };
    if (next.phase === "Blocked" && next.blocker.length < 3)
      throw new BadRequestException("Add a short reason for the blocker.");
    if (next.project_id !== task.project_id || next.owner_id !== task.owner_id) {
      const project = projects.find((p) => p.id === next.project_id);
      if (!project || !people.some((p) => p.id === next.owner_id) ||
          !(await scopePeople(this.db, project.branch_id)).some((p) => p.id === next.owner_id))
        throw unavailable();
    }
    const changed = [
      ...(next.title !== task.title ? ["title"] : []),
      ...(next.project_id !== task.project_id ? ["project"] : []),
      ...(next.owner_id !== task.owner_id ? ["assignee"] : []),
      ...(next.due_date !== task.due_date ? ["due date"] : []),
      ...(next.description !== task.description ? ["description"] : []),
      ...(next.phase !== task.phase || (next.phase === "Blocked" && next.blocker !== task.blocker) ? ["status"] : []),
    ];
    if (!changed.length) return { ok: true };
    const stamp = new Date().toISOString();
    const note = actualUser.id !== user.id ? ` (via delegate ${actualUser.name})` : "";
    (await this.db.exec("BEGIN"));
    try {
      const updated = (await this.db
        .prepare(
          "UPDATE tasks SET title=?,project_id=?,owner_id=?,due_date=?,description=?,phase=?,blocker=?,completed_at=?,completed_by=?,updated_at=?,version=version+1 WHERE id=? AND version=?",
        )
        .run(
          next.title, next.project_id, next.owner_id, next.due_date, next.description,
          next.phase,
          next.phase === "Blocked" ? next.blocker : "",
          next.phase === "Done" ? (task.completed_at ?? stamp) : null,
          next.phase === "Done" ? (task.completed_by ?? user.id) : null,
          stamp,
          task.id,
          input.version,
        ));
      if (!updated.changes)
        throw new ConflictException("This task changed. Close this sheet and reopen it to load the latest version.");
      (await this.db
        .prepare("INSERT INTO activity VALUES (?,?,?,?,?)")
        .run(
          randomUUID(),
          task.id,
          user.id,
          (changed.length === 1 && changed[0] === "status"
            ? (next.phase === "Blocked" ? `Flagged a blocker: ${next.blocker}` : `Changed status to ${next.phase}.`)
            : `Updated task: ${changed.join(", ")}.`) + note,
          stamp,
        ));
      (await this.db.exec("COMMIT"));
    } catch (error) {
      (await this.db.exec("ROLLBACK"));
      throw error;
    }
    (await refreshInbox(this.db, this.context.timezone, this.context.now()));
    return { ok: true };
  }

  async comment(session: Session, id: string, body: RequestBody<"comment">) {
    const { user, actualUser } = session;
    if (!(await this.context.forUser(user)).tasks.some((t) => t.id === id)) throw unavailable();
    const { message } = body;
    const note = actualUser.id !== user.id ? ` (via delegate ${actualUser.name})` : "";
    (await this.db
      .prepare("INSERT INTO activity VALUES (?,?,?,?,?)")
      .run(randomUUID(), id, user.id, message + note, new Date().toISOString()));
    return { ok: true };
  }

  async createTask(session: Session, body: RequestBody<"createTask">) {
    const { user, actualUser } = session;
    const { people, projects } = (await this.context.forUser(user));
    const input = body;
    const project = projects.find((p) => p.id === input.project_id);
    if (
      !project ||
      !people.some((p) => p.id === input.owner_id) ||
      !(await scopePeople(this.db, project.branch_id)).some((p) => p.id === input.owner_id)
    )
      throw unavailable();
    const id = `OR-${randomUUID().slice(0, 8).toUpperCase()}`;
    const stamp = new Date().toISOString();
    const note = actualUser.id !== user.id ? ` (via delegate ${actualUser.name})` : "";
    (await this.db.exec("BEGIN"));
    try {
      (await this.db
        .prepare(
          "INSERT INTO tasks(id,title,project_id,owner_id,phase,due_date,description,blocker,completed_at,completed_by,updated_at) VALUES (?,?,?,?,?,?,?,?,?,?,?)",
        )
        .run(
          id,
          input.title,
          input.project_id,
          input.owner_id,
          input.phase,
          input.due_date,
          input.description,
          input.phase === "Blocked" ? input.blocker : "",
          input.phase === "Done" ? stamp : null,
          input.phase === "Done" ? user.id : null,
          stamp,
        ));
      (await this.db
        .prepare("INSERT INTO activity VALUES (?,?,?,?,?)")
        .run(
          randomUUID(),
          id,
          user.id,
          `Created task in ${input.phase}.${input.phase === "Blocked" ? ` Blocker: ${input.blocker}` : ""}${note}`,
          stamp,
        ));
      (await this.db.exec("COMMIT"));
    } catch (error) {
      (await this.db.exec("ROLLBACK"));
      throw error;
    }
    (await refreshInbox(this.db, this.context.timezone, this.context.now()));
    return { id };
  }

  async deleteTask(user: Person, id: string) {
    if (!(await this.context.forUser(user)).tasks.some((t) => t.id === id)) throw unavailable();
    (await this.db.exec("BEGIN"));
    try {
      (await this.db.prepare("DELETE FROM activity WHERE task_id=?").run(id));
      (await this.db.prepare("DELETE FROM tasks WHERE id=?").run(id));
      (await this.db.exec("COMMIT"));
    } catch (error) {
      (await this.db.exec("ROLLBACK"));
      throw error;
    }
    (await refreshInbox(this.db, this.context.timezone, this.context.now()));
    return { ok: true };
  }
}
