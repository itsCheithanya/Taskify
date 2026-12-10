import { BadRequestException, ConflictException, ForbiddenException, Inject, Injectable, UnauthorizedException } from "@nestjs/common";
import { createHash, randomBytes, randomUUID, scryptSync, timingSafeEqual } from "node:crypto";
import type { RequestBody } from "../models/request-schemas.ts";
import { hashPassword } from "../models/demo-data.ts";
import type { RuntimeStore } from "../models/runtime-database.ts";
import { preferences } from "./notifications.ts";
import { DATABASE, WorkspaceContext } from "./workspace-context.ts";
import type { Session } from "./workspace-context.ts";
import { unavailable } from "./errors.ts";

const digest = (value: string) => createHash("sha256").update(value).digest("hex");

@Injectable()
export class AuthService {
  constructor(
    @Inject(DATABASE) private readonly db: RuntimeStore,
    private readonly context: WorkspaceContext,
  ) {}

  async login(body: RequestBody<"login">) {
    const input = body;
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
    return { token, user: (await this.context.person(String(record.id))) };
  }

  async signup(body: RequestBody<"signup">) {
    const input = body;
    (await this.db.exec("BEGIN IMMEDIATE"));
    try {
      if ((await this.db.prepare("SELECT id FROM users WHERE email=? OR username=?").get(input.email, input.email)))
        throw new ConflictException("An account already uses this email. Please sign in.");
      const id = randomUUID();
      (await this.db.prepare(
        "INSERT INTO users(id,name,email,password_hash,role,title,team,parent_id,phone) VALUES (?,?,?,?,?,?,?,?,?)",
      ).run(
        id, input.name, input.email, hashPassword(input.password),
        "employee", input.title, input.team, null, input.phone ?? null,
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
    const user = (await this.context.person(String(session.user_id)));
    if (!user) throw new UnauthorizedException("Please sign in.");
    const actualUser = session.impersonator_id
      ? (await this.context.person(String(session.impersonator_id)))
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

  async impersonate(session: Session, body: RequestBody<"impersonate">) {
    if (session.actualUser.id !== session.user.id)
      throw new BadRequestException(
        "Stop viewing on behalf of someone else before switching again.",
      );
    const { personId } = body;
    if (personId === session.user.id)
      throw new BadRequestException("You already have access to your own workspace.");
    const allowed = (await this.db
      .prepare("SELECT 1 FROM delegates WHERE owner_id=? AND delegate_id=?")
      .get(personId, session.user.id));
    if (!allowed)
      throw new ForbiddenException("You are not authorized to view this person's workspace.");
    const target = (await this.context.person(personId));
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
