import { Injectable } from "@nestjs/common";
import type { CanActivate, ExecutionContext } from "@nestjs/common";
import type { Request } from "express";
import { AuthService } from "../services/auth.service.ts";
import type { Session } from "../services/workspace-context.ts";

export interface OrbitRequest extends Request {
  orbit: Session;
}

@Injectable()
export class SessionGuard implements CanActivate {
  constructor(private readonly service: AuthService) {}
  async canActivate(context: ExecutionContext) {
    const request = context.switchToHttp().getRequest<OrbitRequest>();
    request.orbit = await this.service.authenticate(request.headers.authorization);
    return true;
  }
}
