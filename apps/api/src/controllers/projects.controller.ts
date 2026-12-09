import { Controller, Delete, HttpCode, Param, Patch, Post, Req, UseGuards } from "@nestjs/common";
import { ProjectsService } from "../services/projects.service.ts";
import { SessionGuard } from "../middlewares/session.guard.ts";
import type { OrbitRequest } from "../middlewares/session.guard.ts";
import { ValidatedBody } from "../middlewares/validated-body.ts";
import type { RequestBody } from "../models/request-schemas.ts";

@Controller("api/projects")
@UseGuards(SessionGuard)
export class ProjectsController {
  constructor(private readonly service: ProjectsService) {}
  @Post()
  create(@Req() request: OrbitRequest, @ValidatedBody("createProject") body: RequestBody<"createProject">) {
    return this.service.createProject(request.orbit.user, body);
  }
  @Patch(":id")
  update(@Req() request: OrbitRequest, @Param("id") id: string, @ValidatedBody("updateProject") body: RequestBody<"updateProject">) {
    return this.service.updateProject(request.orbit.user, id, body);
  }
  @Delete(":id")
  @HttpCode(200)
  remove(@Req() request: OrbitRequest, @Param("id") id: string) {
    return this.service.deleteProject(request.orbit.user, id);
  }
}
