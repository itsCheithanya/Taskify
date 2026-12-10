import { BadRequestException, ForbiddenException, SetMetadata, UseGuards, applyDecorators, Injectable } from "@nestjs/common";
import type { CanActivate, ExecutionContext } from "@nestjs/common";
import { Reflector } from "@nestjs/core";
import { SessionGuard } from "./session.guard.ts";
import type { OrbitRequest } from "./session.guard.ts";

type IdentityAction = "delegation" | "reporting" | "switch" | "profile";
const identityAction = Symbol("identityAction");

@Injectable()
export class OwnIdentityGuard implements CanActivate {
  constructor(private readonly reflector: Reflector) {}

  canActivate(context: ExecutionContext) {
    const { orbit } = context.switchToHttp().getRequest<OrbitRequest>();
    if (orbit.actualUser.id === orbit.user.id) return true;
    const action = this.reflector.getAllAndOverride<IdentityAction>(identityAction, [
      context.getHandler(), context.getClass(),
    ]);
    if (action === "switch")
      throw new BadRequestException("Stop viewing on behalf of someone else before switching again.");
    throw new ForbiddenException(action === "reporting"
      ? "Stop viewing on behalf of someone else before managing reporting relationships."
      : "Stop viewing on behalf of someone else before managing this.");
  }
}

export function OwnIdentity(action: IdentityAction) {
  return applyDecorators(SetMetadata(identityAction, action), UseGuards(SessionGuard, OwnIdentityGuard));
}
