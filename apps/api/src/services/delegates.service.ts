import { BadRequestException, ConflictException, ForbiddenException, Inject, Injectable, NotFoundException } from "@nestjs/common";
import type { RequestBody } from "../models/request-schemas.ts";
import type { RuntimeStore } from "../models/runtime-database.ts";
import { DATABASE } from "./workspace-context.ts";
import type { Session } from "./workspace-context.ts";
import { unavailable } from "./errors.ts";

@Injectable()
export class DelegatesService {
  constructor(
    @Inject(DATABASE) private readonly db: RuntimeStore,
  ) {}

  async addDelegate(session: Session, body: RequestBody<"identity">) {
    if (session.actualUser.id !== session.user.id)
      throw new ForbiddenException("Stop viewing on behalf of someone else before managing this.");
    const { identity } = body;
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

  async respondDelegate(session: Session, ownerId: string, body: RequestBody<"accept">) {
    if (session.actualUser.id !== session.user.id)
      throw new ForbiddenException("Stop viewing on behalf of someone else before managing this.");
    const { accept } = body;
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

  async requestImpersonation(session: Session, body: RequestBody<"identity">) {
    if (session.actualUser.id !== session.user.id)
      throw new ForbiddenException("Stop viewing on behalf of someone else before managing this.");
    const { identity } = body;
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

  async respondImpersonation(session: Session, delegateId: string, body: RequestBody<"accept">) {
    if (session.actualUser.id !== session.user.id)
      throw new ForbiddenException("Stop viewing on behalf of someone else before managing this.");
    const { accept } = body;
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
}
