import { Controller, Delete, Get, HttpCode, Param, Patch, Post, Req, UseGuards } from "@nestjs/common";
import { TasksService } from "../services/tasks.service.ts";
import { SessionGuard } from "../middlewares/session.guard.ts";
import type { OrbitRequest } from "../middlewares/session.guard.ts";
import { ValidatedBody } from "../middlewares/validated-body.ts";
import type { RequestBody } from "../models/request-schemas.ts";

@Controller("api/tasks")
@UseGuards(SessionGuard)
export class TasksController {
  constructor(private readonly service: TasksService) {}
  @Get(":id")
  task(@Req() request: OrbitRequest, @Param("id") id: string) {
    return this.service.task(request.orbit.user, id);
  }
  @Post()
  create(@Req() request: OrbitRequest, @ValidatedBody("createTask") body: RequestBody<"createTask">) {
    return this.service.createTask(request.orbit, body);
  }
  @Patch(":id")
  update(@Req() request: OrbitRequest, @Param("id") id: string, @ValidatedBody("updateTask") body: RequestBody<"updateTask">) {
    return this.service.updateTask(request.orbit, id, body);
  }
  @Post(":id/comments")
  comment(@Req() request: OrbitRequest, @Param("id") id: string, @ValidatedBody("comment") body: RequestBody<"comment">) {
    return this.service.comment(request.orbit, id, body);
  }
  @Delete(":id")
  @HttpCode(200)
  remove(@Req() request: OrbitRequest, @Param("id") id: string) {
    return this.service.deleteTask(request.orbit.user, id);
  }
}
