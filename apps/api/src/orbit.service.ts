import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Inject,
  Injectable,
  NotFoundException,
  UnauthorizedException,
} from "@nestjs/common";
import { createHash, randomBytes, randomUUID, scryptSync, timingSafeEqual } from "node:crypto";
import { z } from "zod";
import { hashPassword } from "./database.ts";
import type { Person } from "./database.ts";
import type { RuntimeStore } from "./runtime-database.ts";
import {
  phases,
  publicPersonColumns,
  scopePeople,
  scopedTasks,
  summarize,
  today,
  visibleProjects,
} from "./scope.ts";
import { preferences, refreshInbox } from "./notifications.ts";

export const DATABASE = Symbol("ORBIT_DATABASE");
export const CLOCK = Symbol("ORBIT_CLOCK");
export const WORKER_ENABLED = Symbol("ORBIT_WORKER_ENABLED");
export interface Session {
  user: Person;
  actualUser: Person;
  tokenHash: string;
}
const dateSchema = z
  .string()
  .regex(/^\d{4}-\d{2}-\d{2}$/)
  .refine((value) => {
    const date = new Date(`${value}T00:00:00Z`);
    return !Number.isNaN(date.getTime()) && date.toISOString().slice(0, 10) === value;
  }, "Enter a valid calendar date (YYYY-MM-DD).");
const timeSchema = z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/);
const digest = (value: string) => createHash("sha256").update(value).digest("hex");
const unavailable = () => new NotFoundException("This item is unavailable.");

@Injectable()
export class OrbitService {
  readonly timezone = process.env.ORG_TIMEZONE ?? "Asia/Kolkata";
  constructor(
    @Inject(DATABASE) private readonly db: RuntimeStore,
    @Inject(CLOCK) private readonly now: () => Date,
  ) {
    new Intl.DateTimeFormat("en", { timeZone: this.timezone }).format();
  }
  private async person(id: string) {
    return (await this.db
      .prepare(`SELECT ${publicPersonColumns} FROM users WHERE id=?`)
      .get(id)) as unknown as Person;
  }
  private async context(user: Person) {
    const people = (await scopePeople(this.db, user.id));
    const tasks = (await scopedTasks(this.db, user.id));
    const projects = (await visibleProjects(
      this.db,
      user,
      tasks,
      people,
      today(this.timezone, this.now()),
    ));
    return { user, people, tasks, projects };
  }
  async login(body: unknown) {
    const input = z
      .object({ email: z.string().trim().min(3).max(254), password: z.string().min(1).max(256) })
      .parse(body);
    const identity = input.email.toLowerCase();
    const record = (await this.db
      .prepare("SELECT id,password_hash FROM users WHERE email=? OR username=?")
      .get(identity, identity));
    const [salt, expected] = String(record?.password_hash ?? "orbit-invalid:").split(":");
    const computed = scryptSync(input.password, salt!, 64);
    const expectedBuffer = expected ? Buffer.from(expected, "hex") : Buffer.alloc(64);
    if (
      !record ||
      expectedBuffer.length !== computed.length ||
      !timingSafeEqual(computed, expectedBuffer)
    )
      throw new UnauthorizedException("Email or password is incorrect.");
    const token = randomBytes(32).toString("base64url");
    (await this.db.prepare("DELETE FROM sessions WHERE expires_at<=?").run(new Date().toISOString()));
    (await this.db
      .prepare("INSERT INTO sessions(token_hash,user_id,expires_at) VALUES (?,?,?)")
      .run(digest(token), String(record.id), new Date(Date.now() + 7 * 86400_000).toISOString()));
    return { token, user: (await this.person(String(record.id))) };
  }
  async signup(body: unknown) {
    const input = z
      .object({
        name: z.string().trim().min(2).max(100),
        email: z.string().trim().max(254).pipe(z.email()).transform((value) => value.toLowerCase()),
        password: z.string().min(12).max(256),
        title: z.string().trim().min(2).max(100),
        team: z.string().trim().min(2).max(100),
      })
      .parse(body);
    (await this.db.exec("BEGIN IMMEDIATE"));
    try {
      if ((await this.db.prepare("SELECT id FROM users WHERE email=? OR username=?").get(input.email, input.email)))
        throw new ConflictException("An account already uses this email. Please sign in.");
      const id = randomUUID();
      (await this.db.prepare(
        "INSERT INTO users(id,name,email,password_hash,role,title,team,parent_id) VALUES (?,?,?,?,?,?,?,?)",
      ).run(
        id, input.name, input.email, hashPassword(input.password),
        "employee", input.title, input.team, null,
      ));
      (await this.db.prepare("INSERT INTO preferences(user_id) VALUES (?)").run(id));
      (await this.db.exec("COMMIT"));
    } catch (error) {
      (await this.db.exec("ROLLBACK"));
      if (typeof error === "object" && error !== null && "code" in error && error.code === "23505")
        throw new ConflictException("An account already uses this email. Please sign in.");
      throw error;
    }
    return { ok: true };
  }
  async authenticate(authorization?: string): Promise<Session> {
    const match = authorization?.match(/^Bearer (\S+)$/);
    if (!match?.[1]) throw new UnauthorizedException("Please sign in.");
    const tokenHash = digest(match[1]);
    const session = (await this.db
      .prepare("SELECT user_id,impersonator_id FROM sessions WHERE token_hash=? AND expires_at>?")
      .get(tokenHash, new Date().toISOString()));
    if (!session) throw new UnauthorizedException("Your session expired. Please sign in again.");
    const user = (await this.person(String(session.user_id)));
    if (!user) throw new UnauthorizedException("Please sign in.");
    const actualUser = session.impersonator_id
      ? (await this.person(String(session.impersonator_id)))
      : user;
    if (!actualUser) throw new UnauthorizedException("Please sign in.");
    if (session.impersonator_id && !(await this.db.prepare(
      "SELECT 1 FROM delegates WHERE owner_id=? AND delegate_id=?",
    ).get(user.id, actualUser.id))) {
      (await this.db.prepare("DELETE FROM sessions WHERE token_hash=?").run(tokenHash));
      throw new UnauthorizedException("Delegated access has been revoked.");
    }
    return { user, actualUser, tokenHash };
  }
  async logout(session: Session) {
    if (session.actualUser.id !== session.user.id) {
      // Impersonation session: revoke only this delegated access, not the real account's devices.
      (await this.db.prepare("DELETE FROM sessions WHERE token_hash=?").run(session.tokenHash));
      return { ok: true, stoppedImpersonating: true };
    }
    (await this.db.prepare("DELETE FROM devices WHERE user_id=?").run(session.user.id));
    (await this.db.prepare("DELETE FROM sessions WHERE token_hash=?").run(session.tokenHash));
    return { ok: true };
  }
  async workspace(session: Session) {
    const { user, actualUser } = session;
    const { people, tasks, projects } = (await this.context(user));
    const date = today(this.timezone, this.now());
    const prefs = (await preferences(this.db, user.id));
    const mutedProjects = (JSON.parse(prefs.muted_projects) as string[]).filter((id) =>
      projects.some((p) => p.id === id),
    );
    const myDelegates = (await this.db
      .prepare(
        `SELECT ${publicPersonColumns} FROM users WHERE id IN (SELECT delegate_id FROM delegates WHERE owner_id=?)`,
      )
      .all(actualUser.id)) as unknown as Person[];
    const delegatedToMe = (await this.db
      .prepare(
        `SELECT ${publicPersonColumns} FROM users WHERE id IN (SELECT owner_id FROM delegates WHERE delegate_id=?)`,
      )
      .all(actualUser.id)) as unknown as Person[];
    const incomingRequests = (await this.db
      .prepare(`SELECT ${publicPersonColumns} FROM users WHERE id IN (SELECT owner_id FROM delegate_requests WHERE delegate_id=?)`)
      .all(actualUser.id)) as unknown as Person[];
    const outgoingRequests = (await this.db
      .prepare(`SELECT ${publicPersonColumns} FROM users WHERE id IN (SELECT delegate_id FROM delegate_requests WHERE owner_id=?)`)
      .all(actualUser.id)) as unknown as Person[];
    const incomingAccessRequests = (await this.db
      .prepare(`SELECT ${publicPersonColumns} FROM users WHERE id IN (SELECT delegate_id FROM impersonation_requests WHERE owner_id=?)`)
      .all(actualUser.id)) as unknown as Person[];
    const outgoingAccessRequests = (await this.db
      .prepare(`SELECT ${publicPersonColumns} FROM users WHERE id IN (SELECT owner_id FROM impersonation_requests WHERE delegate_id=?)`)
      .all(actualUser.id)) as unknown as Person[];
    const reportingManagers = (await this.db.prepare(
      `SELECT ${publicPersonColumns} FROM users WHERE id IN
       (SELECT parent_id FROM users WHERE id=? UNION SELECT manager_id FROM reporting_links WHERE user_id=?)`,
    ).all(actualUser.id, actualUser.id)) as unknown as Person[];
    const reportingReports = (await this.db.prepare(
      `SELECT ${publicPersonColumns} FROM users WHERE id IN
       (SELECT id FROM users WHERE parent_id=? UNION SELECT user_id FROM reporting_links WHERE manager_id=?)`,
    ).all(actualUser.id, actualUser.id)) as unknown as Person[];
    const incomingReportingRequests = (await this.db.prepare(
      `SELECT ${publicPersonColumns} FROM users WHERE id IN (SELECT user_id FROM reporting_requests WHERE manager_id=?)`,
    ).all(actualUser.id)) as unknown as Person[];
    const outgoingReportingRequests = (await this.db.prepare(
      `SELECT ${publicPersonColumns} FROM users WHERE id IN (SELECT manager_id FROM reporting_requests WHERE user_id=?)`,
    ).all(actualUser.id)) as unknown as Person[];
    return {
      user,
      people,
      tasks: tasks.map((t) => ({
        ...t,
        owner_name: people.find((p) => p.id === t.owner_id)!.name,
        project_name: projects.find((p) => p.id === t.project_id)!.name,
        overdue: t.phase !== "Done" && t.due_date < date,
      })),
      projects: await Promise.all(projects.map(async (project) => {
        const branch = new Set((await scopePeople(this.db, project.branch_id)).map((person) => person.id));
        return { ...project, assignable_owner_ids: people.filter((person) => branch.has(person.id)).map((person) => person.id) };
      })),
      teams: await this.teamsFor(user, people),
      summary: summarize(tasks, date),
      projectSummary: {
        total: projects.length,
        done: projects.filter((p) => p.phase === "Done").length,
        inProgress: projects.filter((p) => p.phase === "In progress").length,
        notStarted: projects.filter((p) => p.phase === "Not started").length,
        overdue: projects.filter((p) => p.summary.overdue > 0).length,
      },
      preferences: { ...prefs, muted_projects: JSON.stringify(mutedProjects) },
      timezone: this.timezone,
      date,
      updatedAt: new Date().toISOString(),
      pushAvailable: process.env.PUSH_ENABLED === "true",
      actualUser,
      impersonating: actualUser.id !== user.id,
      reporting: { managers: reportingManagers, reports: reportingReports, incomingRequests: incomingReportingRequests, outgoingRequests: outgoingReportingRequests },
      delegation: { myDelegates, delegatedToMe, incomingRequests, outgoingRequests, incomingAccessRequests, outgoingAccessRequests },
    };
  }
  async task(user: Person, id: string) {
    const { tasks, people } = (await this.context(user));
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
      manager: owner.parent_id ? { name: (await this.person(owner.parent_id)).name } : null,
      managers: managers.map((manager) => ({ name: manager.name })),
      activity,
    };
  }
  async updateTask(session: Session, id: string, body: unknown) {
    const { user, actualUser } = session;
    const { tasks, people, projects } = (await this.context(user));
    const task = tasks.find((t) => t.id === id);
    if (!task) throw unavailable();
    const input = z
      .object({
        title: z.string().trim().min(2).max(150).optional(),
        project_id: z.string().min(1).optional(),
        owner_id: z.string().min(1).optional(),
        due_date: dateSchema.optional(),
        description: z.string().trim().max(5000).optional(),
        phase: z.enum(phases).optional(),
        blocker: z.string().trim().max(1000).optional(),
        version: z.number().int().positive(),
      })
      .parse(body);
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
    (await refreshInbox(this.db, this.timezone, this.now()));
    return { ok: true };
  }
  async comment(session: Session, id: string, body: unknown) {
    const { user, actualUser } = session;
    if (!(await this.context(user)).tasks.some((t) => t.id === id)) throw unavailable();
    const { message } = z.object({ message: z.string().trim().min(1).max(2000) }).parse(body);
    const note = actualUser.id !== user.id ? ` (via delegate ${actualUser.name})` : "";
    (await this.db
      .prepare("INSERT INTO activity VALUES (?,?,?,?,?)")
      .run(randomUUID(), id, user.id, message + note, new Date().toISOString()));
    return { ok: true };
  }
  async createTask(session: Session, body: unknown) {
    const { user, actualUser } = session;
    const { people, projects } = (await this.context(user));
    const input = z
      .object({
        title: z.string().trim().min(2).max(150),
        project_id: z.string(),
        owner_id: z.string(),
        due_date: dateSchema,
        description: z.string().trim().max(5000).default(""),
        phase: z.enum(phases).default("Not started"),
        blocker: z.string().trim().max(1000).default(""),
      })
      .refine((value) => value.phase !== "Blocked" || value.blocker.length >= 3, {
        message: "Add a short reason for the blocker.",
        path: ["blocker"],
      })
      .parse(body);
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
    (await refreshInbox(this.db, this.timezone, this.now()));
    return { id };
  }
  async createProject(user: Person, body: unknown) {
    const { people } = (await this.context(user));
    const input = z
      .object({
        name: z.string().trim().min(2).max(100),
        owner_id: z.string(),
        due_date: dateSchema,
      })
      .parse(body);
    const owner = people.find((p) => p.id === input.owner_id);
    if (!owner) throw unavailable();
    const id = randomUUID();
    (await this.db
      .prepare("INSERT INTO projects(id,name,owner_id,branch_id,due_date) VALUES (?,?,?,?,?)")
      .run(id, input.name, owner.id, owner.id, input.due_date));
    return { id };
  }
  async updateProject(user: Person, id: string, body: unknown) {
    const { people, projects } = await this.context(user);
    const project = projects.find((p) => p.id === id);
    if (!project || !people.some((p) => p.id === project.owner_id)) throw unavailable();
    const input = z
      .object({
        name: z.string().trim().min(2).max(100).optional(),
        due_date: dateSchema.optional(),
        phase: z.enum(["Done", "In progress", "Not started"]).optional(),
      })
      .refine((value) => Object.values(value).some((v) => v !== undefined), {
        message: "Nothing to update.",
      })
      .parse(body);
    if (input.phase !== undefined && project.owner_id !== user.id) throw unavailable();
    (await this.db
      .prepare("UPDATE projects SET name=COALESCE(?,name), due_date=COALESCE(?,due_date), phase=COALESCE(?,phase) WHERE id=?")
      .run(input.name ?? null, input.due_date ?? null, input.phase ?? null, id));
    return { ok: true };
  }
  async deleteProject(user: Person, id: string) {
    const { people, tasks, projects } = await this.context(user);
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
  async deleteTask(user: Person, id: string) {
    if (!(await this.context(user)).tasks.some((t) => t.id === id)) throw unavailable();
    (await this.db.exec("BEGIN"));
    try {
      (await this.db.prepare("DELETE FROM activity WHERE task_id=?").run(id));
      (await this.db.prepare("DELETE FROM tasks WHERE id=?").run(id));
      (await this.db.exec("COMMIT"));
    } catch (error) {
      (await this.db.exec("ROLLBACK"));
      throw error;
    }
    (await refreshInbox(this.db, this.timezone, this.now()));
    return { ok: true };
  }
  // Teams are visible to members and to anyone whose scope includes the creator.
  // Member lists are always trimmed to the viewer's scope.
  private async teamsFor(user: Person, people: Person[]) {
    const visible = new Set(people.map((p) => p.id));
    const teams = await this.db
      .prepare(
        `SELECT id,name,created_by,created_at FROM teams
         WHERE id IN (SELECT team_id FROM team_members WHERE user_id=?) OR created_by IN (${people.map(() => "?").join(",") || "NULL"})
         ORDER BY lower(name), created_at`,
      )
      .all(user.id, ...people.map((p) => p.id));
    if (!teams.length) return [];
    const members = await this.db
      .prepare(`SELECT team_id,user_id FROM team_members WHERE team_id IN (${teams.map(() => "?").join(",")})`)
      .all(...teams.map((t) => t.id as string));
    return teams.map((team) => ({
      id: team.id as string,
      name: team.name as string,
      created_by: team.created_by as string,
      created_at: team.created_at as string,
      manageable: visible.has(team.created_by as string),
      member_ids: members
        .filter((m) => m.team_id === team.id && visible.has(m.user_id as string))
        .map((m) => m.user_id as string),
    }));
  }
  private teamInput(people: Person[], body: unknown, partial: boolean) {
    const shape = z.object({
      name: z.string().trim().min(2, "Team name needs at least 2 characters.").max(60),
      member_ids: z.array(z.string()).max(200),
    });
    const input = (partial ? shape.partial() : shape).parse(body);
    if (input.member_ids?.some((id) => !people.some((p) => p.id === id))) throw unavailable();
    return { name: input.name, member_ids: input.member_ids && [...new Set(input.member_ids)] };
  }
  async createTeam(user: Person, body: unknown) {
    const { people } = await this.context(user);
    const input = this.teamInput(people, body, false);
    const id = randomUUID();
    (await this.db.exec("BEGIN"));
    try {
      (await this.db
        .prepare("INSERT INTO teams(id,name,created_by,created_at) VALUES (?,?,?,?)")
        .run(id, input.name!, user.id, new Date().toISOString()));
      for (const member of input.member_ids!)
        (await this.db.prepare("INSERT INTO team_members(team_id,user_id) VALUES (?,?)").run(id, member));
      (await this.db.exec("COMMIT"));
    } catch (error) {
      (await this.db.exec("ROLLBACK"));
      throw error;
    }
    return { id };
  }
  private async manageableTeam(user: Person, id: string) {
    const { people } = await this.context(user);
    const team = (await this.teamsFor(user, people)).find((t) => t.id === id);
    if (!team) throw unavailable();
    if (!team.manageable)
      throw new ForbiddenException("Only the team creator or their managers can change this team.");
    return { people, team };
  }
  async updateTeam(user: Person, id: string, body: unknown) {
    const { people } = await this.manageableTeam(user, id);
    const input = this.teamInput(people, body, true);
    (await this.db.exec("BEGIN"));
    try {
      if (input.name !== undefined)
        (await this.db.prepare("UPDATE teams SET name=? WHERE id=?").run(input.name, id));
      if (input.member_ids !== undefined) {
        // Members outside the editor's scope are kept untouched.
        const visible = people.map((p) => p.id);
        (await this.db
          .prepare(`DELETE FROM team_members WHERE team_id=? AND user_id IN (${visible.map(() => "?").join(",")})`)
          .run(id, ...visible));
        for (const member of input.member_ids)
          (await this.db.prepare("INSERT INTO team_members(team_id,user_id) VALUES (?,?)").run(id, member));
      }
      (await this.db.exec("COMMIT"));
    } catch (error) {
      (await this.db.exec("ROLLBACK"));
      throw error;
    }
    return { ok: true };
  }
  async deleteTeam(user: Person, id: string) {
    await this.manageableTeam(user, id);
    (await this.db.prepare("DELETE FROM teams WHERE id=?").run(id));
    return { ok: true };
  }
  async inbox(user: Person) {
    (await refreshInbox(this.db, this.timezone, this.now()));
    const { tasks, projects } = (await this.context(user));
    const rows = (await this.db
      .prepare(
        "SELECT id,project_id,kind,snapshot,created_at,read_at FROM notifications WHERE user_id=? ORDER BY created_at DESC",
      )
      .all(user.id));
    const notifications = rows.flatMap((n) => {
      const project = projects.find((p) => p.id === n.project_id);
      if (!project) return [];
      const snapshot = JSON.parse(String(n.snapshot)) as {
        summary: ReturnType<typeof summarize>;
        taskVersions: string;
        snapshotAt?: string;
        escalations?: {
          taskId: string;
          title: string;
          ownerId: string;
          ownerName: string;
          dueDate: string;
        }[];
        reminders?: {
          taskId: string;
          title: string;
          ownerId: string;
          ownerName: string;
          dueDate: string;
        }[];
      };
      const owners = tasks
        .filter((t) => t.project_id === project.id)
        .map((t) => `${t.id}:${t.owner_id}`)
        .sort()
        .join("|");
      if (snapshot.taskVersions !== owners) return [];
      return [
        {
          id: n.id,
          project_id: n.project_id,
          kind: n.kind,
          created_at: snapshot.snapshotAt ?? n.created_at,
          read_at: n.read_at,
          project_name: project.name,
          team: project.team,
          owner_name: project.owner_name,
          summary: snapshot.summary,
          changed: JSON.stringify(snapshot.summary) !== JSON.stringify(project.summary),
          escalations: snapshot.escalations ?? [],
          reminders: snapshot.reminders ?? [],
        },
      ];
    });
    notifications.sort((a, b) => String(b.created_at).localeCompare(String(a.created_at)));
    return { notifications };
  }
  async readNotice(user: Person, id: string) {
    const result = (await this.db
      .prepare("UPDATE notifications SET read_at=COALESCE(read_at,?) WHERE id=? AND user_id=?")
      .run(new Date().toISOString(), id, user.id));
    if (!result.changes) throw unavailable();
    return { ok: true };
  }
  async updatePreferences(user: Person, body: unknown) {
    const { projects } = (await this.context(user));
    const input = z
      .object({
        daily_time: timeSchema,
        push: z.boolean(),
        urgent: z.boolean(),
        quiet_start: timeSchema,
        quiet_end: timeSchema,
        muted_projects: z.array(z.string()).max(500),
        project_filter: z.enum(["All", "Overdue", "Done", "In progress", "Not started"]),
        task_filter: z.enum(["All", "Overdue", "Done", "In progress", "Not started", "Blocked"]),
      })
      .parse(body);
    if (input.push && process.env.PUSH_ENABLED !== "true")
      throw new BadRequestException(
        "Push delivery is not configured on this server. Your inbox is still available.",
      );
    if (input.muted_projects.some((id) => !projects.some((p) => p.id === id))) throw unavailable();
    (await this.db
      .prepare(
        "UPDATE preferences SET daily_time=?,push=?,urgent=?,quiet_start=?,quiet_end=?,muted_projects=?,project_filter=?,task_filter=? WHERE user_id=?",
      )
      .run(
        input.daily_time,
        Number(input.push),
        Number(input.urgent),
        input.quiet_start,
        input.quiet_end,
        JSON.stringify(input.muted_projects),
        input.project_filter,
        input.task_filter,
        user.id,
      ));
    return { ok: true };
  }
  async registerDevice(user: Person, body: unknown) {
    const { token } = z
      .object({ token: z.string().regex(/^(ExponentPushToken|ExpoPushToken)\[[A-Za-z0-9_-]+\]$/) })
      .parse(body);
    (await this.db
      .prepare(
        "INSERT INTO devices VALUES (?,?) ON CONFLICT(token) DO UPDATE SET user_id=excluded.user_id",
      )
      .run(token, user.id));
    return { ok: true };
  }
  async requestReporting(session: Session, body: unknown) {
    if (session.actualUser.id !== session.user.id)
      throw new ForbiddenException("Stop viewing on behalf of someone else before managing reporting relationships.");
    const { email } = z.object({ email: z.string().trim().email().max(254) }).parse(body);
    const manager = (await this.db.prepare("SELECT id FROM users WHERE lower(email)=?").get(email.toLowerCase()));
    if (!manager) throw new NotFoundException("No account found for that email.");
    const managerId = String(manager.id);
    if (managerId === session.user.id) throw new BadRequestException("You cannot report to yourself.");
    if ((await scopePeople(this.db, session.user.id)).some((p) => p.id === managerId))
      throw new BadRequestException("This reporting relationship would create a cycle.");
    if ((await this.db.prepare("SELECT 1 FROM users WHERE id=? AND parent_id=? UNION SELECT 1 FROM reporting_links WHERE user_id=? AND manager_id=?")
      .get(session.user.id, managerId, session.user.id, managerId)))
      throw new ConflictException("This reporting relationship already exists.");
    (await this.db.prepare("INSERT INTO reporting_requests(user_id,manager_id,created_at) VALUES (?,?,?) ON CONFLICT(user_id,manager_id) DO NOTHING")
      .run(session.user.id, managerId, new Date().toISOString()));
    return { ok: true };
  }
  async respondReporting(session: Session, userId: string, body: unknown) {
    if (session.actualUser.id !== session.user.id)
      throw new ForbiddenException("Stop viewing on behalf of someone else before managing reporting relationships.");
    const { accept } = z.object({ accept: z.boolean() }).parse(body);
    (await this.db.exec("BEGIN IMMEDIATE"));
    try {
      const request = (await this.db.prepare("DELETE FROM reporting_requests WHERE user_id=? AND manager_id=?")
        .run(userId, session.user.id));
      if (!request.changes) throw unavailable();
      if (accept) {
        if ((await scopePeople(this.db, userId)).some((p) => p.id === session.user.id))
          throw new BadRequestException("This reporting relationship would create a cycle.");
        if ((await this.db.prepare("SELECT 1 FROM users WHERE id=? AND parent_id=?").get(userId, session.user.id)))
          throw new ConflictException("This reporting relationship already exists.");
        (await this.db.prepare("INSERT INTO reporting_links(user_id,manager_id,created_at) VALUES (?,?,?) ON CONFLICT(user_id,manager_id) DO NOTHING")
          .run(userId, session.user.id, new Date().toISOString()));
      }
      (await this.db.exec("COMMIT"));
    } catch (error) {
      (await this.db.exec("ROLLBACK"));
      throw error;
    }
    return { ok: true };
  }
  async cancelReporting(session: Session, managerId: string) {
    if (session.actualUser.id !== session.user.id)
      throw new ForbiddenException("Stop viewing on behalf of someone else before managing reporting relationships.");
    if (!(await this.db.prepare("DELETE FROM reporting_requests WHERE user_id=? AND manager_id=?").run(session.user.id, managerId)).changes)
      throw unavailable();
    return { ok: true };
  }
  async removeReporting(session: Session, otherId: string) {
    if (session.actualUser.id !== session.user.id)
      throw new ForbiddenException("Stop viewing on behalf of someone else before managing reporting relationships.");
    (await this.db.exec("BEGIN IMMEDIATE"));
    try {
      const removed = (await this.db.prepare("DELETE FROM reporting_links WHERE (user_id=? AND manager_id=?) OR (user_id=? AND manager_id=?)")
        .run(session.user.id, otherId, otherId, session.user.id));
      const legacy = (await this.db.prepare("UPDATE users SET parent_id=NULL WHERE (id=? AND parent_id=?) OR (id=? AND parent_id=?)")
        .run(session.user.id, otherId, otherId, session.user.id));
      if (!removed.changes && !legacy.changes) throw unavailable();
      (await this.db.exec("COMMIT"));
    } catch (error) {
      (await this.db.exec("ROLLBACK"));
      throw error;
    }
    return { ok: true };
  }
  async addDelegate(session: Session, body: unknown) {
    if (session.actualUser.id !== session.user.id)
      throw new ForbiddenException("Stop viewing on behalf of someone else before managing this.");
    const { identity } = z.object({ identity: z.string().trim().min(1).max(254) }).parse(body);
    const person = (await this.db.prepare("SELECT id FROM users WHERE lower(email)=? OR lower(username)=?")
      .get(identity.toLowerCase(), identity.toLowerCase()));
    if (!person) throw new NotFoundException("No account found for that email or username.");
    const personId = String(person.id);
    if (personId === session.user.id)
      throw new BadRequestException("You already have access to your own workspace.");
    if ((await this.db.prepare("SELECT 1 FROM delegates WHERE owner_id=? AND delegate_id=?").get(session.user.id, personId)))
      throw new ConflictException("This person already has access.");
    (await this.db
      .prepare(
        "INSERT INTO delegate_requests(owner_id,delegate_id,created_at) VALUES (?,?,?) ON CONFLICT(owner_id,delegate_id) DO NOTHING",
      )
      .run(session.user.id, personId, new Date().toISOString()));
    return { ok: true };
  }
  async respondDelegate(session: Session, ownerId: string, body: unknown) {
    if (session.actualUser.id !== session.user.id)
      throw new ForbiddenException("Stop viewing on behalf of someone else before managing this.");
    const { accept } = z.object({ accept: z.boolean() }).parse(body);
    (await this.db.exec("BEGIN IMMEDIATE"));
    try {
      const request = (await this.db.prepare("DELETE FROM delegate_requests WHERE owner_id=? AND delegate_id=?")
        .run(ownerId, session.user.id));
      if (!request.changes) throw unavailable();
      if (accept) {
        (await this.db.prepare("INSERT INTO delegates(owner_id,delegate_id,created_at) VALUES (?,?,?) ON CONFLICT(owner_id,delegate_id) DO NOTHING")
          .run(ownerId, session.user.id, new Date().toISOString()));
        (await this.db.prepare("DELETE FROM impersonation_requests WHERE owner_id=? AND delegate_id=?")
          .run(ownerId, session.user.id));
      }
      (await this.db.exec("COMMIT"));
    } catch (error) {
      (await this.db.exec("ROLLBACK"));
      throw error;
    }
    return { ok: true };
  }
  async cancelDelegateRequest(session: Session, delegateId: string) {
    if (session.actualUser.id !== session.user.id)
      throw new ForbiddenException("Stop viewing on behalf of someone else before managing this.");
    const result = (await this.db.prepare("DELETE FROM delegate_requests WHERE owner_id=? AND delegate_id=?")
      .run(session.user.id, delegateId));
    if (!result.changes) throw unavailable();
    return { ok: true };
  }
  async requestImpersonation(session: Session, body: unknown) {
    if (session.actualUser.id !== session.user.id)
      throw new ForbiddenException("Stop viewing on behalf of someone else before managing this.");
    const { identity } = z.object({ identity: z.string().trim().min(1).max(254) }).parse(body);
    const person = (await this.db.prepare("SELECT id FROM users WHERE lower(email)=? OR lower(username)=?")
      .get(identity.toLowerCase(), identity.toLowerCase()));
    if (!person) throw new NotFoundException("No account found for that email or username.");
    const ownerId = String(person.id);
    if (ownerId === session.user.id)
      throw new BadRequestException("You already have access to your own workspace.");
    if ((await this.db.prepare("SELECT 1 FROM delegates WHERE owner_id=? AND delegate_id=?").get(ownerId, session.user.id)))
      throw new ConflictException("You already have access to this workspace.");
    (await this.db.prepare("INSERT INTO impersonation_requests(owner_id,delegate_id,created_at) VALUES (?,?,?) ON CONFLICT(owner_id,delegate_id) DO NOTHING")
      .run(ownerId, session.user.id, new Date().toISOString()));
    return { ok: true };
  }
  async respondImpersonation(session: Session, delegateId: string, body: unknown) {
    if (session.actualUser.id !== session.user.id)
      throw new ForbiddenException("Stop viewing on behalf of someone else before managing this.");
    const { accept } = z.object({ accept: z.boolean() }).parse(body);
    (await this.db.exec("BEGIN IMMEDIATE"));
    try {
      const request = (await this.db.prepare("DELETE FROM impersonation_requests WHERE owner_id=? AND delegate_id=?")
        .run(session.user.id, delegateId));
      if (!request.changes) throw unavailable();
      if (accept) {
        (await this.db.prepare("INSERT INTO delegates(owner_id,delegate_id,created_at) VALUES (?,?,?) ON CONFLICT(owner_id,delegate_id) DO NOTHING")
          .run(session.user.id, delegateId, new Date().toISOString()));
        (await this.db.prepare("DELETE FROM delegate_requests WHERE owner_id=? AND delegate_id=?")
          .run(session.user.id, delegateId));
      }
      (await this.db.exec("COMMIT"));
    } catch (error) {
      (await this.db.exec("ROLLBACK"));
      throw error;
    }
    return { ok: true };
  }
  async cancelImpersonationRequest(session: Session, ownerId: string) {
    if (session.actualUser.id !== session.user.id)
      throw new ForbiddenException("Stop viewing on behalf of someone else before managing this.");
    const result = (await this.db.prepare("DELETE FROM impersonation_requests WHERE owner_id=? AND delegate_id=?")
      .run(ownerId, session.user.id));
    if (!result.changes) throw unavailable();
    return { ok: true };
  }
  async removeDelegate(session: Session, delegateId: string) {
    if (session.actualUser.id !== session.user.id)
      throw new ForbiddenException("Stop viewing on behalf of someone else before managing this.");
    const result = (await this.db
      .prepare("DELETE FROM delegates WHERE owner_id=? AND delegate_id=?")
      .run(session.user.id, delegateId));
    if (!result.changes) throw unavailable();
    (await this.db.prepare("DELETE FROM sessions WHERE user_id=? AND impersonator_id=?").run(session.user.id, delegateId));
    return { ok: true };
  }
  async impersonate(session: Session, body: unknown) {
    if (session.actualUser.id !== session.user.id)
      throw new BadRequestException(
        "Stop viewing on behalf of someone else before switching again.",
      );
    const { personId } = z.object({ personId: z.string().min(1) }).parse(body);
    if (personId === session.user.id)
      throw new BadRequestException("You already have access to your own workspace.");
    const allowed = (await this.db
      .prepare("SELECT 1 FROM delegates WHERE owner_id=? AND delegate_id=?")
      .get(personId, session.user.id));
    if (!allowed)
      throw new ForbiddenException("You are not authorized to view this person's workspace.");
    const target = (await this.person(personId));
    if (!target) throw unavailable();
    const token = randomBytes(32).toString("base64url");
    (await this.db
      .prepare(
        "INSERT INTO sessions(token_hash,user_id,expires_at,impersonator_id) VALUES (?,?,?,?)",
      )
      .run(
        digest(token),
        personId,
        new Date(Date.now() + 4 * 3600_000).toISOString(),
        session.user.id,
      ));
    return { token, user: target, actualUser: session.user };
  }
}
