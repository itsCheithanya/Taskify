import { Controller, Delete, HttpCode, Param, Post, Req } from "@nestjs/common";
import { ReportingService } from "../services/reporting.service.ts";
import { OwnIdentity } from "../middlewares/own-identity.guard.ts";
import type { OrbitRequest } from "../middlewares/session.guard.ts";
import { ValidatedBody } from "../middlewares/validated-body.ts";
import type { RequestBody } from "../models/request-schemas.ts";

@Controller("api/reporting")
@OwnIdentity("reporting")
export class ReportingController {
  constructor(private readonly service: ReportingService) {}
  @Post("requests")
  request(@Req() req: OrbitRequest, @ValidatedBody("reportingEmail") body: RequestBody<"reportingEmail">) { return this.service.requestReporting(req.orbit, body); }
  @Post("requests/:id")
  @HttpCode(200)
  respond(@Req() req: OrbitRequest, @Param("id") id: string, @ValidatedBody("accept") body: RequestBody<"accept">) { return this.service.respondReporting(req.orbit, id, body); }
  @Delete("requests/:id")
  @HttpCode(200)
  cancel(@Req() req: OrbitRequest, @Param("id") id: string) { return this.service.cancelReporting(req.orbit, id); }
  @Delete("links/:id")
  @HttpCode(200)
  remove(@Req() req: OrbitRequest, @Param("id") id: string) { return this.service.removeReporting(req.orbit, id); }
}
