import { BadRequestException, Inject, Injectable } from "@nestjs/common";
import type { RequestBody } from "../models/request-schemas.ts";
import type { Person } from "../models/entities.ts";
import type { RuntimeStore } from "../models/runtime-database.ts";
import { publicPersonColumns, scopePeople, summarize, today } from "../models/scope.ts";
import { preferences } from "./notifications.ts";
import { DATABASE, WorkspaceContext } from "./workspace-context.ts";
import type { Session } from "./workspace-context.ts";
import { TeamsService } from "./teams.service.ts";
import { unavailable } from "./errors.ts";

@Injectable()
export class WorkspaceService {
  constructor(
    @Inject(DATABASE) private readonly db: RuntimeStore,
    private readonly context: WorkspaceContext,
    private readonly teams: TeamsService,
  ) {}

  async workspace(session: Session) {
    const { user, actualUser } = session;
    const { people, tasks, projects } = (await this.context.forUser(user));
    const date = today(this.context.timezone, this.context.now());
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
      teams: await this.teams.teamsFor(user, people),
      summary: summarize(tasks, date),
      projectSummary: {
        total: projects.length,
        done: projects.filter((p) => p.phase === "Done").length,
        inProgress: projects.filter((p) => p.phase === "In progress").length,
        notStarted: projects.filter((p) => p.phase === "Not started").length,
        overdue: projects.filter((p) => p.summary.overdue > 0).length,
      },
      preferences: { ...prefs, muted_projects: JSON.stringify(mutedProjects) },
      timezone: this.context.timezone,
      date,
      updatedAt: new Date().toISOString(),
      pushAvailable: process.env.PUSH_ENABLED === "true",
      actualUser,
      impersonating: actualUser.id !== user.id,
      reporting: { managers: reportingManagers, reports: reportingReports, incomingRequests: incomingReportingRequests, outgoingRequests: outgoingReportingRequests },
      delegation: { myDelegates, delegatedToMe, incomingRequests, outgoingRequests, incomingAccessRequests, outgoingAccessRequests },
    };
  }

  async updatePreferences(user: Person, body: RequestBody<"preferences">) {
    const { projects } = (await this.context.forUser(user));
    const input = body;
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

  async updateProfile(user: Person, body: RequestBody<"profile">) {
    (await this.db.prepare("UPDATE users SET phone=? WHERE id=?").run(body.phone, user.id));
    return { ok: true, phone: body.phone };
  }

  async registerDevice(user: Person, body: RequestBody<"device">) {
    const { token } = body;
    (await this.db
      .prepare(
        "INSERT INTO devices VALUES (?,?) ON CONFLICT(token) DO UPDATE SET user_id=excluded.user_id",
      )
      .run(token, user.id));
    return { ok: true };
  }
}
