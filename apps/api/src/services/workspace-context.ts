import { Inject, Injectable } from "@nestjs/common";
import type { Person } from "../models/entities.ts";
import type { RuntimeStore } from "../models/runtime-database.ts";
import { publicPersonColumns, scopePeople, scopedTasks, today, visibleProjects } from "../models/scope.ts";

export const DATABASE = Symbol("ORBIT_DATABASE");
export const CLOCK = Symbol("ORBIT_CLOCK");
export const WORKER_ENABLED = Symbol("ORBIT_WORKER_ENABLED");
export interface Session {
  user: Person;
  actualUser: Person;
  tokenHash: string;
}
@Injectable()
export class WorkspaceContext {
  readonly timezone = process.env.ORG_TIMEZONE ?? "Asia/Kolkata";
  constructor(
    @Inject(DATABASE) readonly db: RuntimeStore,
    @Inject(CLOCK) readonly now: () => Date,
  ) {
    new Intl.DateTimeFormat("en", { timeZone: this.timezone }).format();
  }
  async person(id: string) {
    return (await this.db
      .prepare(`SELECT ${publicPersonColumns} FROM users WHERE id=?`)
      .get(id)) as unknown as Person;
  }
  async forUser(user: Person) {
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
}
