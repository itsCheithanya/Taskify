import { ForbiddenException, Inject, Injectable } from "@nestjs/common";
import { randomUUID } from "node:crypto";
import type { RequestBody } from "../models/request-schemas.ts";
import type { Person } from "../models/entities.ts";
import type { RuntimeStore } from "../models/runtime-database.ts";
import { DATABASE, WorkspaceContext } from "./workspace-context.ts";
import { unavailable } from "./errors.ts";

@Injectable()
export class TeamsService {
  constructor(
    @Inject(DATABASE) private readonly db: RuntimeStore,
    private readonly context: WorkspaceContext,
  ) {}

  // Teams are visible to members and to anyone whose scope includes the creator.
  // Member lists are always trimmed to the viewer's scope.
  async teamsFor(user: Person, people: Person[]) {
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

  private teamInput(people: Person[], input: RequestBody<"updateTeam">) {
    if (input.member_ids?.some((id) => !people.some((p) => p.id === id))) throw unavailable();
    return { name: input.name, member_ids: input.member_ids && [...new Set(input.member_ids)] };
  }

  async createTeam(user: Person, body: RequestBody<"createTeam">) {
    const { people } = await this.context.forUser(user);
    const input = this.teamInput(people, body);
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
    const { people } = await this.context.forUser(user);
    const team = (await this.teamsFor(user, people)).find((t) => t.id === id);
    if (!team) throw unavailable();
    if (!team.manageable)
      throw new ForbiddenException("Only the team creator or their managers can change this team.");
    return { people, team };
  }

  async updateTeam(user: Person, id: string, body: RequestBody<"updateTeam">) {
    const { people } = await this.manageableTeam(user, id);
    const input = this.teamInput(people, body);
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
}
