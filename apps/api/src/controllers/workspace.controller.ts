import { Controller, Get, HttpCode, Post, Put, Req, UseGuards } from "@nestjs/common";
import { WorkspaceService } from "../services/workspace.service.ts";
import { SessionGuard } from "../middlewares/session.guard.ts";
import type { OrbitRequest } from "../middlewares/session.guard.ts";
import { OwnIdentity } from "../middlewares/own-identity.guard.ts";
import { ValidatedBody } from "../middlewares/validated-body.ts";
import type { RequestBody } from "../models/request-schemas.ts";

@Controller("api")
@UseGuards(SessionGuard)
export class WorkspaceController {
  constructor(private readonly service: WorkspaceService) {}
  @Get("workspace")
  workspace(@Req() request: OrbitRequest) {
    return this.service.workspace(request.orbit);
  }
  @Put("preferences")
  preferences(@Req() request: OrbitRequest, @ValidatedBody("preferences") body: RequestBody<"preferences">) {
    return this.service.updatePreferences(request.orbit.user, body);
  }
  @Put("profile")
  @OwnIdentity("profile")
  profile(@Req() request: OrbitRequest, @ValidatedBody("profile") body: RequestBody<"profile">) {
    return this.service.updateProfile(request.orbit.user, body);
  }
  @Post("devices")
  @HttpCode(200)
  device(@Req() request: OrbitRequest, @ValidatedBody("device") body: RequestBody<"device">) {
    return this.service.registerDevice(request.orbit.user, body);
  }
}
