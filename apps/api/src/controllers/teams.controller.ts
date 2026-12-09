import { Controller, Delete, HttpCode, Param, Patch, Post, Req, UseGuards } from "@nestjs/common";
import { TeamsService } from "../services/teams.service.ts";
import { SessionGuard } from "../middlewares/session.guard.ts";
import type { OrbitRequest } from "../middlewares/session.guard.ts";
import { ValidatedBody } from "../middlewares/validated-body.ts";
import type { RequestBody } from "../models/request-schemas.ts";

@Controller("api/teams")
@UseGuards(SessionGuard)
export class TeamsController {
  constructor(private readonly service: TeamsService) {}
  @Post()
  create(@Req() request: OrbitRequest, @ValidatedBody("createTeam") body: RequestBody<"createTeam">) {
    return this.service.createTeam(request.orbit.user, body);
  }
  @Patch(":id")
  update(@Req() request: OrbitRequest, @Param("id") id: string, @ValidatedBody("updateTeam") body: RequestBody<"updateTeam">) {
    return this.service.updateTeam(request.orbit.user, id, body);
  }
  @Delete(":id")
  @HttpCode(200)
  remove(@Req() request: OrbitRequest, @Param("id") id: string) {
    return this.service.deleteTeam(request.orbit.user, id);
  }
}
