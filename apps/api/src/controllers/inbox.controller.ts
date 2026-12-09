import { Controller, Get, Param, Patch, Req, UseGuards } from "@nestjs/common";
import { InboxService } from "../services/inbox.service.ts";
import { SessionGuard } from "../middlewares/session.guard.ts";
import type { OrbitRequest } from "../middlewares/session.guard.ts";

@Controller("api/inbox")
@UseGuards(SessionGuard)
export class InboxController {
  constructor(private readonly service: InboxService) {}
  @Get()
  inbox(@Req() request: OrbitRequest) {
    return this.service.inbox(request.orbit.user);
  }
  @Patch(":id")
  read(@Req() request: OrbitRequest, @Param("id") id: string) {
    return this.service.readNotice(request.orbit.user, id);
  }
}
