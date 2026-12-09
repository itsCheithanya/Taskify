import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  Injectable,
  Param,
  Patch,
  Post,
  Put,
  Req,
  UseGuards,
} from "@nestjs/common";
import type { CanActivate, ExecutionContext } from "@nestjs/common";
import type { Request } from "express";
import { OrbitService } from "./orbit.service.ts";
import type { Session } from "./orbit.service.ts";

interface OrbitRequest extends Request {
  orbit: Session;
}

@Injectable()
export class SessionGuard implements CanActivate {
  constructor(private readonly service: OrbitService) {}
  async canActivate(context: ExecutionContext) {
    const request = context.switchToHttp().getRequest<OrbitRequest>();
    request.orbit = await this.service.authenticate(request.headers.authorization);
    return true;
  }
}
@Controller()
export class HealthController {
  @Get("health")
  health() {
    return { status: "ok" };
  }
}
@Controller("api")
export class AuthController {
  constructor(private readonly service: OrbitService) {}
  @Post("login")
  @HttpCode(200)
  login(@Body() body: unknown) {
    return this.service.login(body);
  }
  @Post("signup")
  @HttpCode(201)
  signup(@Body() body: unknown) {
    return this.service.signup(body);
  }
  @Post("logout")
  @HttpCode(200)
  @UseGuards(SessionGuard)
  logout(@Req() request: OrbitRequest) {
    return this.service.logout(request.orbit);
  }
  @Post("impersonate")
  @HttpCode(200)
  @UseGuards(SessionGuard)
  impersonate(@Req() request: OrbitRequest, @Body() body: unknown) {
    return this.service.impersonate(request.orbit, body);
  }
}
@Controller("api/delegates")
@UseGuards(SessionGuard)
export class DelegatesController {
  constructor(private readonly service: OrbitService) {}
  @Post("access-requests")
  requestAccess(@Req() request: OrbitRequest, @Body() body: unknown) {
    return this.service.requestImpersonation(request.orbit, body);
  }
  @Post("access-requests/:id")
  @HttpCode(200)
  respondAccess(@Req() request: OrbitRequest, @Param("id") id: string, @Body() body: unknown) {
    return this.service.respondImpersonation(request.orbit, id, body);
  }
  @Delete("access-requests/:id")
  @HttpCode(200)
  cancelAccess(@Req() request: OrbitRequest, @Param("id") id: string) {
    return this.service.cancelImpersonationRequest(request.orbit, id);
  }
  @Post()
  add(@Req() request: OrbitRequest, @Body() body: unknown) {
    return this.service.addDelegate(request.orbit, body);
  }
  @Delete(":id")
  @HttpCode(200)
  remove(@Req() request: OrbitRequest, @Param("id") id: string) {
    return this.service.removeDelegate(request.orbit, id);
  }
  @Post("requests/:id")
  @HttpCode(200)
  respond(@Req() request: OrbitRequest, @Param("id") id: string, @Body() body: unknown) {
    return this.service.respondDelegate(request.orbit, id, body);
  }
  @Delete("requests/:id")
  @HttpCode(200)
  cancel(@Req() request: OrbitRequest, @Param("id") id: string) {
    return this.service.cancelDelegateRequest(request.orbit, id);
  }
}
@Controller("api")
@UseGuards(SessionGuard)
export class WorkspaceController {
  constructor(private readonly service: OrbitService) {}
  @Get("workspace")
  workspace(@Req() request: OrbitRequest) {
    return this.service.workspace(request.orbit);
  }
  @Put("preferences")
  preferences(@Req() request: OrbitRequest, @Body() body: unknown) {
    return this.service.updatePreferences(request.orbit.user, body);
  }
  @Post("devices")
  @HttpCode(200)
  device(@Req() request: OrbitRequest, @Body() body: unknown) {
    return this.service.registerDevice(request.orbit.user, body);
  }
}
@Controller("api/reporting")
@UseGuards(SessionGuard)
export class ReportingController {
  constructor(private readonly service: OrbitService) {}
  @Post("requests")
  request(@Req() req: OrbitRequest, @Body() body: unknown) { return this.service.requestReporting(req.orbit, body); }
  @Post("requests/:id")
  @HttpCode(200)
  respond(@Req() req: OrbitRequest, @Param("id") id: string, @Body() body: unknown) { return this.service.respondReporting(req.orbit, id, body); }
  @Delete("requests/:id")
  @HttpCode(200)
  cancel(@Req() req: OrbitRequest, @Param("id") id: string) { return this.service.cancelReporting(req.orbit, id); }
  @Delete("links/:id")
  @HttpCode(200)
  remove(@Req() req: OrbitRequest, @Param("id") id: string) { return this.service.removeReporting(req.orbit, id); }
}
@Controller("api/tasks")
@UseGuards(SessionGuard)
export class TasksController {
  constructor(private readonly service: OrbitService) {}
  @Get(":id")
  task(@Req() request: OrbitRequest, @Param("id") id: string) {
    return this.service.task(request.orbit.user, id);
  }
  @Post()
  create(@Req() request: OrbitRequest, @Body() body: unknown) {
    return this.service.createTask(request.orbit, body);
  }
  @Patch(":id")
  update(@Req() request: OrbitRequest, @Param("id") id: string, @Body() body: unknown) {
    return this.service.updateTask(request.orbit, id, body);
  }
  @Post(":id/comments")
  comment(@Req() request: OrbitRequest, @Param("id") id: string, @Body() body: unknown) {
    return this.service.comment(request.orbit, id, body);
  }
  @Delete(":id")
  @HttpCode(200)
  remove(@Req() request: OrbitRequest, @Param("id") id: string) {
    return this.service.deleteTask(request.orbit.user, id);
  }
}
@Controller("api/projects")
@UseGuards(SessionGuard)
export class ProjectsController {
  constructor(private readonly service: OrbitService) {}
  @Post()
  create(@Req() request: OrbitRequest, @Body() body: unknown) {
    return this.service.createProject(request.orbit.user, body);
  }
  @Patch(":id")
  update(@Req() request: OrbitRequest, @Param("id") id: string, @Body() body: unknown) {
    return this.service.updateProject(request.orbit.user, id, body);
  }
  @Delete(":id")
  @HttpCode(200)
  remove(@Req() request: OrbitRequest, @Param("id") id: string) {
    return this.service.deleteProject(request.orbit.user, id);
  }
}
@Controller("api/teams")
@UseGuards(SessionGuard)
export class TeamsController {
  constructor(private readonly service: OrbitService) {}
  @Post()
  create(@Req() request: OrbitRequest, @Body() body: unknown) {
    return this.service.createTeam(request.orbit.user, body);
  }
  @Patch(":id")
  update(@Req() request: OrbitRequest, @Param("id") id: string, @Body() body: unknown) {
    return this.service.updateTeam(request.orbit.user, id, body);
  }
  @Delete(":id")
  @HttpCode(200)
  remove(@Req() request: OrbitRequest, @Param("id") id: string) {
    return this.service.deleteTeam(request.orbit.user, id);
  }
}
@Controller("api/inbox")
@UseGuards(SessionGuard)
export class InboxController {
  constructor(private readonly service: OrbitService) {}
  @Get()
  inbox(@Req() request: OrbitRequest) {
    return this.service.inbox(request.orbit.user);
  }
  @Patch(":id")
  read(@Req() request: OrbitRequest, @Param("id") id: string) {
    return this.service.readNotice(request.orbit.user, id);
  }
}
