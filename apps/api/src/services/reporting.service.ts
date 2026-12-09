import { BadRequestException, ConflictException, ForbiddenException, Inject, Injectable, NotFoundException } from "@nestjs/common";
import type { RequestBody } from "../models/request-schemas.ts";
import type { RuntimeStore } from "../models/runtime-database.ts";
import { scopePeople } from "../models/scope.ts";
import { DATABASE } from "./workspace-context.ts";
import type { Session } from "./workspace-context.ts";
import { unavailable } from "./errors.ts";

@Injectable()
export class ReportingService {
  constructor(
    @Inject(DATABASE) private readonly db: RuntimeStore,
  ) {}

  async requestReporting(session: Session, body: RequestBody<"reportingEmail">) {
    if (session.actualUser.id !== session.user.id)
      throw new ForbiddenException("Stop viewing on behalf of someone else before managing reporting relationships.");
    const { email } = body;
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

  async respondReporting(session: Session, userId: string, body: RequestBody<"accept">) {
    if (session.actualUser.id !== session.user.id)
      throw new ForbiddenException("Stop viewing on behalf of someone else before managing reporting relationships.");
    const { accept } = body;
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
}
